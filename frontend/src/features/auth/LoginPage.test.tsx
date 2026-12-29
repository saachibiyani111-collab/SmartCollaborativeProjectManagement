import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/services/api';
import { guestValue, renderApp } from '@/test/utils';
import LoginPage from './LoginPage';

const login = vi.fn();
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ ...guestValue(), login }) }));

function renderLogin() {
  return renderApp(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/dashboard" element={<h1>Dashboard reached</h1>} />
    </Routes>,
    '/login',
  );
}

describe('LoginPage', () => {
  beforeEach(() => {
    login.mockClear();
  });

  it('asks for both fields before calling the server', async () => {
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Please enter your e-mail address or username.')).toBeInTheDocument();
    expect(screen.getByText('Please enter your password.')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('signs in and opens the dashboard', async () => {
    login.mockResolvedValue(undefined);
    renderLogin();
    await userEvent.type(screen.getByLabelText(/^E-mail or username/), 'manager');
    await userEvent.type(screen.getByLabelText(/^Password/), 'manager123');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(login).toHaveBeenCalledWith('manager', 'manager123'));
    expect(await screen.findByText('Dashboard reached')).toBeInTheDocument();
  });

  it('shows the reason when the server rejects the credentials', async () => {
    login.mockRejectedValue(new ApiError('The e-mail/username or password is not correct.', 401, 'UNAUTHORIZED'));
    renderLogin();
    await userEvent.type(screen.getByLabelText(/^E-mail or username/), 'manager');
    await userEvent.type(screen.getByLabelText(/^Password/), 'wrong-password');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The e-mail/username or password is not correct.');
    expect(screen.queryByText('Dashboard reached')).not.toBeInTheDocument();
  });

  it('can show and hide the password', async () => {
    renderLogin();
    const field = screen.getByLabelText(/^Password/);
    expect(field).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(field).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(field).toHaveAttribute('type', 'password');
  });
});
