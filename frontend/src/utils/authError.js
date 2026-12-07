const AUTH_ERROR_MESSAGES = {
  invalid_credentials: 'That email and password combination doesn’t match. Check them and try again.',
  email_not_confirmed: 'Please verify your email address before logging in. Check your inbox for the confirmation link.',
  email_not_verified: 'Please verify your email address before continuing. Check your inbox for the confirmation link.',
  user_already_exists: 'An account with this email already exists. Try logging in instead.',
  email_exists: 'An account with this email already exists. Try logging in instead.',
  weak_password: 'That password is too weak. Choose a stronger password with at least 6 characters.',
  email_address_invalid: 'That email address doesn’t look valid. Check it and try again.',
  validation_failed: 'Some of the information is invalid. Check the form and try again.',
  signup_disabled: 'New account registration is temporarily unavailable. Please try again later.',
  email_provider_disabled: 'Email sign-up is currently unavailable. Please try again later.',
  over_email_send_rate_limit: 'Too many confirmation emails have been requested. Please wait a few minutes and try again.',
  over_request_rate_limit: 'There have been too many attempts. Please wait a few minutes and try again.',
  too_many_requests: 'There have been too many attempts. Please wait a few minutes and try again.',
  user_banned: 'This account is currently unable to sign in. Please contact support.',
  supabase_not_configured: 'Sign-in is temporarily unavailable. Please try again later.',
  supabase_unavailable: 'We can’t reach the sign-in service right now. Please try again shortly.',
};

export function getAuthErrorMessage(error, action) {
  const code = String(error?.code || '').toLowerCase();
  if (AUTH_ERROR_MESSAGES[code]) return AUTH_ERROR_MESSAGES[code];

  if (error?.isNetworkError || error?.status === 0 || error instanceof TypeError) {
    return 'We couldn’t connect to the sign-in service. Check your internet connection and try again.';
  }
  if (error?.status === 429) {
    return AUTH_ERROR_MESSAGES.too_many_requests;
  }
  if (error?.status >= 500) {
    return 'The sign-in service is temporarily unavailable. Please try again shortly.';
  }

  return action === 'signup'
    ? 'We couldn’t create your account. Check your details and try again.'
    : 'We couldn’t log you in. Check your email and password and try again.';
}
