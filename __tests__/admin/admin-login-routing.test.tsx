import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const mockRedirect = jest.fn((target: string) => {
  throw new Error(`NEXT_REDIRECT:${target}`);
});

jest.mock('next/navigation', () => ({
  redirect: (target: string) => mockRedirect(target),
  useRouter: () => ({ replace: jest.fn(), refresh: jest.fn() }),
}));

const mockGetAuthorizedUser = jest.fn();
jest.mock('@/lib/admin-auth', () => ({
  getAuthorizedUser: () => mockGetAuthorizedUser(),
}));

jest.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signOut: jest.fn(), signInWithPassword: jest.fn() } }),
}));

import AdminLayout from '../../app/admin/(protected)/layout';
import AdminLoginLayout, { dynamic as loginDynamic } from '../../app/admin/login/layout';

function findPages(dir: string, root = dir): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findPages(full, root));
    } else if (entry.isFile() && entry.name === 'page.tsx') {
      results.push(path.relative(root, full).replace(/\\/g, '/'));
    }
  }
  return results.sort();
}

describe('Admin route group & /admin/login isolation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('keeps /admin/login uncached (force-dynamic) and renders without redirecting when signed out', () => {
    expect(loginDynamic).toBe('force-dynamic');
    mockGetAuthorizedUser.mockResolvedValue(null);

    const html = renderToStaticMarkup(
      React.createElement(AdminLoginLayout, null, React.createElement('div', null, 'Admin Login Form')),
    );

    expect(html).toContain('Admin Login Form');
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockGetAuthorizedUser).not.toHaveBeenCalled();
  });

  it('redirects signed-out requests on protected /admin routes to /admin/login', async () => {
    mockGetAuthorizedUser.mockResolvedValue(null);

    await expect(
      AdminLayout({ children: React.createElement('div', null, 'Secret Admin Content') }),
    ).rejects.toThrow('NEXT_REDIRECT:/admin/login');

    expect(mockRedirect).toHaveBeenCalledWith('/admin/login');
  });

  it('redirects authenticated non-admin users (e.g. editor) to /admin/login', async () => {
    mockGetAuthorizedUser.mockResolvedValue({
      id: 'user-1',
      email: 'editor@globaltravelreport.com',
      role: 'editor',
    });

    await expect(
      AdminLayout({ children: React.createElement('div', null, 'Secret Admin Content') }),
    ).rejects.toThrow('NEXT_REDIRECT:/admin/login');

    expect(mockRedirect).toHaveBeenCalledWith('/admin/login');
  });

  it('renders protected /admin layout for authenticated admin users', async () => {
    mockGetAuthorizedUser.mockResolvedValue({
      id: 'admin-1',
      email: 'admin@globaltravelreport.com',
      role: 'admin',
    });

    const element = await AdminLayout({
      children: React.createElement('div', null, 'Admin Dashboard'),
    });
    const html = renderToStaticMarkup(element);

    expect(mockRedirect).not.toHaveBeenCalled();
    expect(html).toContain('Global Travel Report Admin');
    expect(html).toContain('admin@globaltravelreport.com');
    expect(html).toContain('Admin Dashboard');
  });

  it('isolates /admin/login outside app/admin/(protected) and protects every other /admin page', () => {
    const adminRoot = path.join(process.cwd(), 'app', 'admin');
    expect(fs.existsSync(path.join(adminRoot, 'layout.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(adminRoot, '(protected)', 'layout.tsx'))).toBe(true);

    const pages = findPages(adminRoot);
    expect(pages).toContain('login/page.tsx');

    const unprotectedPages = pages.filter((p) => !p.startsWith('(protected)/'));
    expect(unprotectedPages).toEqual(['login/page.tsx']);

    // Verify all key protected admin routes live inside (protected)
    expect(pages).toContain('(protected)/page.tsx');
    expect(pages).toContain('(protected)/stories/page.tsx');
    expect(pages).toContain('(protected)/story-drafts/page.tsx');
    expect(pages).toContain('(protected)/dashboard/page.tsx');
    expect(pages).toContain('(protected)/analytics/page.tsx');
    expect(pages).toContain('(protected)/submissions/page.tsx');
  });

  it('does not rely on request headers to bypass auth in app/admin/(protected)/layout.tsx', () => {
    const protectedLayoutSource = fs.readFileSync(
      path.join(process.cwd(), 'app', 'admin', '(protected)', 'layout.tsx'),
      'utf8',
    );
    expect(protectedLayoutSource).not.toMatch(/x-pathname|x-invoke-path|x-matched-path|next\/headers/);
  });
});
