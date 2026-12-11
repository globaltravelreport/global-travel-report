import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

jest.mock('react-google-recaptcha', () => {
  const React = require('react');
  const Mock = React.forwardRef(function MockRecaptcha(
    props: { onChange: (t: string | null) => void },
    ref: React.Ref<{ reset: () => void }>
  ) {
    React.useImperativeHandle(ref, () => ({ reset: jest.fn() }));
    return <button type="button" onClick={() => props.onChange('page-token')}>solve-captcha</button>;
  });
  return { __esModule: true, default: Mock };
});

describe('Contact page', () => {
  const originalFetch = global.fetch;
  let ContactPage: React.ComponentType;

  beforeAll(() => {
    process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY = 'test-site-key';
    ContactPage = require('../../app/contact/page').default;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  function fillForm() {
    fireEvent.change(screen.getByLabelText(/Your Name/i), { target: { value: 'Jane Traveller' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'jane@example.com' } });
    fireEvent.change(screen.getByLabelText(/Subject/i), { target: { value: 'Hello there' } });
    fireEvent.change(screen.getByLabelText(/Message/i), { target: { value: 'This is a long enough message.' } });
  }

  it('does not submit until the reCAPTCHA is solved', async () => {
    global.fetch = jest.fn() as unknown as typeof fetch;
    render(<ContactPage />);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: /send message/i }));

    expect(await screen.findByText(/not a robot/i)).toBeTruthy();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('sends the reCAPTCHA token in the X-Recaptcha-Token header', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { message: 'Message sent successfully. We will get back to you soon!' } }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<ContactPage />);
    fillForm();
    fireEvent.click(screen.getByText('solve-captcha'));
    fireEvent.click(screen.getByRole('button', { name: /send message/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/contact');
    expect(init.headers['X-Recaptcha-Token']).toBe('page-token');
    expect(await screen.findByText(/sent successfully/i)).toBeTruthy();
  });

  it('shows the server error message when sending fails', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ success: false, message: 'Sorry, we could not save your message. Please try again later.' }),
    }) as unknown as typeof fetch;
    render(<ContactPage />);
    fillForm();
    fireEvent.click(screen.getByText('solve-captcha'));
    fireEvent.click(screen.getByRole('button', { name: /send message/i }));

    expect(await screen.findByText(/could not save your message/i)).toBeTruthy();
  });

  it('has a hidden honeypot and sends the form start time', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    global.fetch = fetchMock as unknown as typeof fetch;
    const { container } = render(<ContactPage />);
    const honeypot = container.querySelector('#company_website') as HTMLInputElement;
    expect(honeypot).toBeTruthy();
    expect(honeypot.tabIndex).toBe(-1);
    expect(honeypot.getAttribute('autocomplete')).toBe('off');
    expect(honeypot.closest('[aria-hidden="true"]')).toBeTruthy();

    fillForm();
    fireEvent.click(screen.getByText('solve-captcha'));
    fireEvent.click(screen.getByRole('button', { name: /send message/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(typeof body.formStartedAt).toBe('number');
    expect(body.formStartedAt).toBeGreaterThan(0);
    expect(body.company_website ?? '').toBe('');
  });
});
