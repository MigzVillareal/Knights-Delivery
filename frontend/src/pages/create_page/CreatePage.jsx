import { useEffect, useRef, useState } from 'react';
import { CATS, FEE_BASE, PICKUP_LOCATIONS, DROPOFF_LOCATIONS } from '../../data.js';
import './CreatePage.css';

const STEPS = [
  { title: 'Your request', description: 'Choose a category and tell us what you need.' },
  { title: 'Delivery route', description: 'Tell your courier where to pick up and deliver.' },
  { title: 'Review & payment', description: 'Check the details before posting your request.' },
];

const CATEGORY_OPTIONS = [
  { id: 'food', icon: 'fa-burger', label: 'Food', cls: 'c-food' },
  { id: 'supplies', icon: 'fa-pen-ruler', label: 'Supplies', cls: 'c-supplies' },
  { id: 'errands', icon: 'fa-person-running', label: 'Errands', cls: 'c-errands' },
  { id: 'printing', icon: 'fa-print', label: 'Printing', cls: 'c-printing' },
];

const PAYMENT_OPTIONS = [
  { id: 'Cash', icon: 'fa-money-bill-wave', label: 'Cash' },
  { id: 'E-Wallet', icon: 'fa-wallet', label: 'E-Wallet' },
];

export default function CreatePage({ onSubmit }) {
  const [step, setStep] = useState(1);
  const [items, setItems] = useState('');
  const [cat, setCat] = useState('');
  const [pickup, setPickup] = useState("Bam-Bam's Canteen");
  const [pickupInstructions, setPickupInstructions] = useState('');
  const [drop, setDrop] = useState('');
  const [dropInstructions, setDropInstructions] = useState('');
  const [notes, setNotes] = useState('');
  const [payment, setPayment] = useState('Cash');
  const [errors, setErrors] = useState({});
  const stepHeadingRef = useRef(null);

  const fee = cat ? FEE_BASE[cat] : 20;
  const catInfo = CATS[cat];

  useEffect(() => {
    stepHeadingRef.current?.focus();
    const scrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    stepHeadingRef.current?.scrollIntoView({ behavior: scrollBehavior, block: 'start' });
  }, [step]);

  function validateStep(stepToValidate) {
    const nextErrors = {};

    if (stepToValidate === 1) {
      if (!items.trim()) nextErrors.items = 'Tell us what to get or do.';
      if (!cat) nextErrors.cat = 'Please pick a category.';
    }

    if (stepToValidate === 2) {
      if (!pickup.trim()) nextErrors.pickup = 'Where should the courier pick this up?';
      if (!drop.trim()) nextErrors.drop = 'Where should we deliver it?';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function goToStep(nextStep) {
    if (nextStep < step) {
      setErrors({});
      setStep(nextStep);
      return;
    }

    if (nextStep === step + 1 && validateStep(step)) {
      setStep(nextStep);
    }
  }

  function handlePost() {
    if (!validateStep(3)) return;

    onSubmit({
      items,
      cat,
      pickup,
      pickupInstructions,
      drop,
      dropInstructions,
      notes,
      payment,
      fee,
    });

    setItems('');
    setCat('');
    setDrop('');
    setDropInstructions('');
    setNotes('');
    setErrors({});
    setStep(1);
  }

  function updateLocation(setLocation, field) {
    return value => {
      setLocation(value);
      setErrors(current => ({ ...current, [field]: '' }));
    };
  }

  return (
    <section className="page active" id="page-create">
      <div className="create-wizard">
        <header className="create-intro">
          <span className="create-eyebrow"><i className="fa-solid fa-bolt" /> QUICK & EASY</span>
          <h1>Create a delivery request</h1>
          <p>Just three quick steps and a Knight will take it from here.</p>
        </header>

        <nav className="create-stepper" aria-label="Request creation steps">
          <ol>
            {STEPS.map((item, index) => {
              const stepNumber = index + 1;
              const isComplete = stepNumber < step;
              const isCurrent = stepNumber === step;

              return (
                <li key={item.title} className={isCurrent ? 'is-current' : isComplete ? 'is-complete' : ''}>
                  <button
                    className="create-step-button"
                    type="button"
                    aria-current={isCurrent ? 'step' : undefined}
                    aria-label={`Step ${stepNumber}: ${item.title}${isComplete ? ', completed' : ''}`}
                    disabled={stepNumber > step}
                    onClick={() => goToStep(stepNumber)}
                  >
                    <span className="create-step-number">
                      {isComplete ? <i className="fa-solid fa-check" /> : stepNumber}
                    </span>
                    <span className="create-step-label">{item.title}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="panel create-step-panel">
          <div className="create-step-heading">
            <span className="create-step-kicker">STEP {step} OF {STEPS.length}</span>
            <h2 ref={stepHeadingRef} tabIndex={-1}>{STEPS[step - 1].title}</h2>
            <p>{STEPS[step - 1].description}</p>
          </div>

          {step === 1 && (
            <div className="create-step-content">
              <div className="field create-category-field">
                <label id="create-category-label">What kind of request is this? <span className="req">*</span></label>
                <div className="catrow create-category-options" role="group" aria-labelledby="create-category-label" aria-describedby={errors.cat ? 'create-category-error' : undefined}>
                  {CATEGORY_OPTIONS.map(option => (
                    <button
                      key={option.id}
                      className={`cat ${option.cls}${cat === option.id ? ' sel' : ''}`}
                      type="button"
                      aria-pressed={cat === option.id}
                      onClick={() => { setCat(option.id); setErrors(current => ({ ...current, cat: '' })); }}
                    >
                      <span className="catcheck"><i className="fa-solid fa-check" /></span>
                      <i className={`fa-solid ${option.icon}`} />
                      <span>{option.label}</span>
                    </button>
                  ))}
                </div>
                {errors.cat && <div className="hint show" id="create-category-error" role="alert">{errors.cat}</div>}
              </div>

              <div className="field">
                <label htmlFor="cs-items">What do you need? <span className="req">*</span></label>
                <textarea
                  className={`input${errors.items ? ' invalid' : ''}`}
                  id="cs-items"
                  rows={4}
                  placeholder="e.g. 2 pcs. lechon manok, 1 rice"
                  value={items}
                  aria-invalid={Boolean(errors.items)}
                  aria-describedby={errors.items ? 'cs-items-error' : undefined}
                  onChange={event => {
                    setItems(event.target.value);
                    setErrors(current => ({ ...current, items: '' }));
                  }}
                />
                {errors.items && <div className="hint show" id="cs-items-error" role="alert">{errors.items}</div>}
                <p className="create-field-note">Include quantities or any details that will help your courier.</p>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="create-step-content">
              <div className="field">
                <label htmlFor="cs-pickup">Pickup location <span className="req">*</span></label>
                <div className="inputwrap">
                  <span className="lead"><i className="fa-solid fa-store" /></span>
                  <input
                    className={`input has-lead${errors.pickup ? ' invalid' : ''}`}
                    id="cs-pickup"
                    placeholder="e.g. Bam-Bam's Canteen, Daily Joe, Xavier Hall"
                    value={pickup}
                    aria-invalid={Boolean(errors.pickup)}
                    aria-describedby={errors.pickup ? 'cs-pickup-error' : undefined}
                    onChange={event => updateLocation(setPickup, 'pickup')(event.target.value)}
                  />
                </div>
                <div className="chips create-location-chips" aria-label="Suggested pickup locations">
                  {PICKUP_LOCATIONS.map(location => (
                    <button
                      key={location}
                      className={`chip-soft${pickup === location ? ' is-selected' : ''}`}
                      type="button"
                      aria-pressed={pickup === location}
                      onClick={() => updateLocation(setPickup, 'pickup')(location)}
                    >
                      {location}
                    </button>
                  ))}
                </div>
                {errors.pickup && <div className="hint show" id="cs-pickup-error" role="alert">{errors.pickup}</div>}
                <label className="create-optional-label" htmlFor="cs-pickup-instructions">Pickup instructions <span>(optional)</span></label>
                <input
                  className="input"
                  id="cs-pickup-instructions"
                  placeholder="e.g. Ask for my prepaid order"
                  value={pickupInstructions}
                  onChange={event => setPickupInstructions(event.target.value)}
                />
              </div>

              <div className="field create-drop-field">
                <label htmlFor="cs-drop">Drop-off location <span className="req">*</span></label>
                <div className="inputwrap">
                  <span className="lead"><i className="fa-solid fa-location-dot" /></span>
                  <input
                    className={`input has-lead${errors.drop ? ' invalid' : ''}`}
                    id="cs-drop"
                    placeholder="e.g. Phelan, Alingal, Santos"
                    value={drop}
                    aria-invalid={Boolean(errors.drop)}
                    aria-describedby={errors.drop ? 'cs-drop-error' : undefined}
                    onChange={event => updateLocation(setDrop, 'drop')(event.target.value)}
                  />
                </div>
                <div className="chips create-location-chips" aria-label="Suggested drop-off locations">
                  {DROPOFF_LOCATIONS.map(location => (
                    <button
                      key={location}
                      className={`chip-soft${drop === location ? ' is-selected' : ''}`}
                      type="button"
                      aria-pressed={drop === location}
                      onClick={() => updateLocation(setDrop, 'drop')(location)}
                    >
                      {location}
                    </button>
                  ))}
                </div>
                {errors.drop && <div className="hint show" id="cs-drop-error" role="alert">{errors.drop}</div>}
                <label className="create-optional-label" htmlFor="cs-drop-instructions">Drop-off instructions <span>(optional)</span></label>
                <input
                  className="input"
                  id="cs-drop-instructions"
                  placeholder="e.g. Leave it with the front desk"
                  value={dropInstructions}
                  onChange={event => setDropInstructions(event.target.value)}
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="create-step-content">
              <section className="create-review-card" aria-label="Request details">
                <div className="create-review-heading">
                  <span className={`tile create-review-icon ${catInfo ? `t-${catInfo.cls}` : 't-neutral'}`}>
                    <i className={`fa-solid fa-${catInfo?.desktop_icon || 'box'}`} />
                  </span>
                  <div>
                    <span className="create-review-label">YOUR REQUEST</span>
                    <h3>{catInfo?.name || 'Delivery request'}</h3>
                  </div>
                  <button className="create-edit-button" type="button" onClick={() => goToStep(1)}>Edit</button>
                </div>
                <p className="create-review-items">{items}</p>
                <div className="create-review-route">
                  <div><i className="fa-solid fa-store" /><span>{pickup}</span></div>
                  <div className="create-route-line" aria-hidden="true" />
                  <div><i className="fa-solid fa-location-dot" /><span>{drop}</span></div>
                </div>
                {pickupInstructions && <p className="create-review-note"><b>Pickup note:</b> {pickupInstructions}</p>}
                {dropInstructions && <p className="create-review-note"><b>Drop-off note:</b> {dropInstructions}</p>}
              </section>

              <div className="field">
                <label>Payment method</label>
                <div className="payseg create-payment-options">
                  {PAYMENT_OPTIONS.map(option => (
                    <button
                      key={option.id}
                      className={payment === option.id ? 'sel' : ''}
                      type="button"
                      aria-pressed={payment === option.id}
                      onClick={() => setPayment(option.id)}
                    >
                      <i className={`fa-solid ${option.icon}`} /> {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <label htmlFor="cs-notes">Anything else for your courier? <span className="create-optional">(optional)</span></label>
                <textarea
                  className="input"
                  id="cs-notes"
                  rows={3}
                  placeholder="e.g. Please get extra chilli oil. Thanks!"
                  value={notes}
                  onChange={event => setNotes(event.target.value)}
                />
              </div>

              <div className="feebox create-fee-box">
                <div>
                  <small>Estimated delivery fee</small>
                  <b>₱{fee} – ₱{fee + 10}</b>
                </div>
                <i className="fa-solid fa-receipt" />
              </div>
              <p className="smallnote create-cancellation-note">Free cancellation until a courier picks up your items.</p>
            </div>
          )}

          <div className={`create-step-actions${step === 1 ? ' is-first-step' : ''}`}>
            {step > 1 ? (
              <button className="btn btn-ghost create-back-button" type="button" onClick={() => goToStep(step - 1)}>
                <i className="fa-solid fa-arrow-left" /> Back
              </button>
            ) : <span />}
            {step < STEPS.length ? (
              <button className="btn btn-primary create-next-button" type="button" onClick={() => goToStep(step + 1)}>
                Continue <i className="fa-solid fa-arrow-right" />
              </button>
            ) : (
              <button className="btn btn-primary create-next-button" type="button" onClick={handlePost}>
                <i className="fa-solid fa-box" /> Post Request
              </button>
            )}
          </div>
        </div>

        <p className="create-trust-note"><i className="fa-solid fa-shield-halved" /> Campus delivery by trusted ADNU student couriers</p>
        <span className="create-step-announcement" aria-live="polite" aria-atomic="true">
          Step {step} of {STEPS.length}: {STEPS[step - 1].title}
        </span>
      </div>
    </section>
  );
}
