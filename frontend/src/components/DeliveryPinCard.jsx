import { useEffect, useState } from 'react';
import { fetchDeliveryPin } from '../api/requests.js';

function getPinErrorMessage(error) {
  if (error?.code === 'DELIVERY_PIN_NOT_AVAILABLE' || error?.status === 404) {
    return 'This delivery PIN is no longer available.';
  }
  if (error?.status === 403) {
    return 'You are not allowed to view this delivery PIN.';
  }
  if (error?.isNetworkError) {
    return 'Could not load your PIN. Check your connection and try again.';
  }
  return 'Could not load your delivery PIN. Please try again.';
}

export default function DeliveryPinCard({ requestId }) {
  const [pin, setPin] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setPin(null);
    setRevealed(false);
    setLoading(false);
    setError('');
  }, [requestId]);

  async function togglePin() {
    if (loading) return;
    if (revealed) {
      setRevealed(false);
      return;
    }
    if (pin) {
      setRevealed(true);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const value = await fetchDeliveryPin(requestId);
      setPin(value);
      setRevealed(true);
    } catch (err) {
      setError(getPinErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="delivery-pin-card" aria-label="Delivery PIN">
      <h3 className="dpin-title">Delivery PIN</h3>

      <div className="dpin-row">
        <span className="dpin-shield" aria-hidden="true">
          <i className="fa-solid fa-shield-halved" />
        </span>

        <p className="dpin-instruction">Show this PIN to your rider when receiving your delivery.</p>

        <div
          className={`dpin-code${revealed ? ' revealed' : ''}${loading ? ' loading' : ''}`}
          aria-live="polite"
          aria-busy={loading}
          aria-label={revealed && pin ? `Delivery PIN ${pin.split('').join(' ')}` : 'Delivery PIN hidden'}
        >
          {revealed && pin
            ? pin.split('').map((digit, index) => (
                <span key={index} className="dpin-digit">{digit}</span>
              ))
            : [0, 1, 2, 3].map(index => (
                <span key={index} className="dpin-dot" aria-hidden="true">•</span>
              ))}
        </div>

        <button
          type="button"
          className="dpin-toggle"
          onClick={togglePin}
          disabled={loading}
          aria-label={revealed ? 'Hide delivery PIN' : 'Reveal delivery PIN'}
          aria-pressed={revealed}
        >
          <i className={`fa-solid ${revealed ? 'fa-eye-slash' : 'fa-eye'}`} aria-hidden="true" />
        </button>
      </div>

      <p className="dpin-note">
        For your security, only share this PIN when your delivery is physically handed over to you.
      </p>

      {error && (
        <div className="dpin-error" role="alert">
          <i className="fa-solid fa-circle-exclamation" aria-hidden="true" />
          <span>{error}</span>
          <button type="button" onClick={togglePin} disabled={loading}>Try again</button>
        </div>
      )}
    </section>
  );
}
