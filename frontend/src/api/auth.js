// Authentication service for Knights Delivery

import { apiRequest, setStoredToken, clearStoredToken, getStoredToken } from './client.js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

function configurationError() {
  const error = new Error('Sign-in is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY for this deployment.');
  error.status = 503;
  error.code = 'SUPABASE_NOT_CONFIGURED';
  throw error;
}

async function authRequest(path, body) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) configurationError();

  let response;
  try {
    response = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}${path}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    const error = new Error('Could not connect to the sign-in service. Check your connection and try again.');
    error.status = 0;
    error.isNetworkError = true;
    throw error;
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error_description || data.msg || data.message || 'Authentication request failed.');
    error.code = data.code || data.error_code || data.error?.code || data.error?.error_code;
    error.status = response.status;
    throw error;
  }
  return data;
}

/** Sign in using email and password against Supabase Auth. */
export async function login({ email, password }) {
  const data = await authRequest('/auth/v1/token?grant_type=password', { email, password });
  if (data.access_token) setStoredToken(data.access_token);
  return data;
}

/**
 * Sign up a new student/runner account
 */
export async function signup({ email, password, fullName, phone }) {
  const data = await authRequest('/auth/v1/signup', {
    email,
    password,
    data: { full_name: fullName, phone },
  });
  if (data.access_token) setStoredToken(data.access_token);
  return { ...data, requiresEmailConfirmation: Boolean(data.user && !data.access_token) };
}

/**
 * Sign out user and remove stored credentials
 */
export function logout() {
  clearStoredToken();
}

/**
 * Check if user has an active token stored
 */
export function isAuthenticated() {
  return Boolean(getStoredToken());
}

