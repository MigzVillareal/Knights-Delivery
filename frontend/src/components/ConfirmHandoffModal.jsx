import { useEffect, useRef, useState } from 'react';
import { formatOrderId } from '../data.js';

const PIN_ERROR_MESSAGES = {
  DELIVERY_PIN_INCORRECT: 'Incorrect PIN. Please ask the customer to provide the correct delivery PIN.',
  DELIVERY_PIN_LOCKED: 'Too many incorrect attempts. Please wait a few minutes before trying again.',
  DELIVERY_PIN_EXPIRED: 'This delivery PIN has expired. Contact support for assistance.',
  DELIVERY_PIN_NOT_AVAILABLE: 'The delivery PIN is not available for this delivery.',
  DELIVERY_PIN_STATE_INVALID: 'Start the delivery before confirming the handoff.',
  DELIVERY_ALREADY_COMPLETED: 'This delivery has already been completed.',
  DELIVERY_PIN_FORMAT_INVALID: 'Enter the 4-digit delivery PIN.',
  VALIDATION_ERROR: 'Enter the 4-digit delivery PIN.',
};

function getErrorMessage(error) {
  if (error?.code && PIN_ERROR_MESSAGES[error.code]) return PIN_ERROR_MESSAGES[error.code];
  if (error?.isNetworkError) {
    return 'Could not reach the server. Check your connection and try again.';
  }
  return 'Could not verify the delivery PIN. Please try again.';
}

export default function ConfirmHandoffModal({ order, onClose, onVerify }) {
  const [digits, setDigits] = useState(['', '', '', '']);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const inputs = useRef([]);
  const submittingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    inputs.current[0]?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = event => {
      if (event.key === 'Escape' && !submittingRef.current) onCloseRef.current();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  function setSubmittingState(value) {
    submittingRef.current = value;
    setSubmitting(value);
  }

  function focusInput(index) {
    const input = inputs.current[index];
    if (input) {
      input.focus();
      input.select();
    }
  }

  function updateDigits(nextDigits, focusIndex) {
    setDigits(nextDigits);
    setError('');
    if (focusIndex !== undefined) focusInput(focusIndex);
  }

  function handleChange(index, event) {
    const numeric = event.target.value.replace(/[^0-9]/g, '');

    if (!numeric) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }

    if (numeric.length > 1) {
      const next = [...digits];
      let cursor = index;
      for (const digit of numeric) {
        if (cursor > 3) break;
        next[cursor] = digit;
        cursor += 1;
      }
      updateDigits(next, Math.min(cursor, 3));
      return;
    }

    const next = [...digits];
    next[index] = numeric;
    updateDigits(next, index < 3 ? index + 1 : index);
  }

  function handleKeyDown(index, event) {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      event.preventDefault();
      const next = [...digits];
      next[index - 1] = '';
      updateDigits(next, index - 1);
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      focusInput(index - 1);
    } else if (event.key === 'ArrowRight' && index < 3) {
      event.preventDefault();
      focusInput(index + 1);
    }
  }

  function handlePaste(event) {
    const pasted = (event.clipboardData?.getData('text') || '').replace(/[^0-9]/g, '').slice(0, 4);
    if (!pasted) return;
    event.preventDefault();
    const next = ['', '', '', ''];
    pasted.split('').forEach((digit, index) => { next[index] = digit; });
    updateDigits(next, pasted.length >= 4 ? 3 : pasted.length);
  }

  async function handleSubmit() {
    if (submittingRef.current) return;

    const pin = digits.join('');
    if (!/^[0-9]{4}$/.test(pin)) {
      setError('Enter the 4-digit delivery PIN.');
      const emptyIndex = digits.findIndex(digit => !digit);
      focusInput(emptyIndex === -1 ? 0 : emptyIndex);
      return;
    }

    setSubmittingState(true);
    setError('');
    try {
      await onVerify(order.id, pin);
      setSuccess(true);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
      setDigits(['', '', '', '']);
      focusInput(0);
    } finally {
      setSubmittingState(false);
    }
  }

  const fee = Number(order.fee) || 0;
  const tip = Number(order.tip) || 0;
  const customerName = order.customerName || order.student || 'Customer';

  return (
    <div
      className="handoff-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !submittingRef.current) onClose();
      }}
    >
      <div
        className="handoff-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="handoff-title"
        onMouseDown={event => event.stopPropagation()}
      >
        <div className="handoff-grabber" aria-hidden="true" />

        <div className="handoff-head">
          <h2 id="handoff-title">Confirm handoff</h2>
          <button
            type="button"
            className="handoff-close"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close confirm handoff"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <div className="handoff-meta">
          <div>
            <small>Delivery ID</small>
            <b>{order.shortId || formatOrderId(order.id)}</b>
          </div>
          <div>
            <small>Customer</small>
            <b>{customerName}</b>
          </div>
        </div>

        <div className="handoff-security">
          <i className="fa-solid fa-shield-halved" aria-hidden="true" />
          <p>Ask the customer for their 4-digit delivery PIN before handing over the order.</p>
        </div>

        <div className="handoff-pin" onPaste={handlePaste} role="group" aria-label="4-digit delivery PIN">
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={element => { inputs.current[index] = element; }}
              className={`handoff-pin-input${digit ? ' filled' : ''}`}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete={index === 0 ? 'one-time-code' : 'off'}
              value={digit}
              onChange={event => handleChange(index, event)}
              onKeyDown={event => handleKeyDown(index, event)}
              onFocus={event => event.target.select()}
              disabled={submitting || success}
              aria-label={`Delivery PIN digit ${index + 1}`}
            />
          ))}
        </div>

        {error && (
          <div className="handoff-alert error" role="alert">
            <i className="fa-solid fa-circle-exclamation" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="handoff-alert success" role="status">
            <i className="fa-solid fa-circle-check" aria-hidden="true" />
            <span>Delivery successfully verified!</span>
          </div>
        )}

        <div className="handoff-summary">
          <div>
            <span>Delivery fee</span>
            <b>₱{fee}</b>
          </div>
          <div>
            <span>Tip earned by you</span>
            <b>₱{tip}</b>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-yellow handoff-confirm"
          onClick={handleSubmit}
          disabled={submitting || success}
        >
          {submitting ? (
            <>
              <i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Verifying…
            </>
          ) : (
            <>
              <i className="fa-solid fa-shield-halved" aria-hidden="true" /> Confirm delivered
            </>
          )}
        </button>
        <button
          type="button"
          className="handoff-cancel"
          onClick={onClose}
          disabled={submitting}
        >
          Not yet
        </button>
      </div>
    </div>
  );
}
