import { useEffect, useState } from 'react';
import { FAQ_ITEMS } from '../../data.js';
import { Toggle } from '../../components/Helpers.jsx';
import { getStudentVerification, submitStudentId } from '../../api/profile.js';
import { formatPhilippineMobileNumber } from '../../utils/phone.js';

function getVerificationErrorMessage(error) {
  switch (error?.code) {
    case 'GBOX_DOMAIN_NOT_CONFIGURED':
      return 'Student ID verification is not available yet because the school email domain has not been configured. Please check back later.';
    case 'EMAIL_VERIFICATION_REQUIRED':
      return 'Confirm your email address using the link sent to your inbox, then try again.';
    case 'GBOX_EMAIL_REQUIRED':
      return 'This account email does not match the approved school email domain.';
    case 'STUDENT_ID_ALREADY_SUBMITTED':
      return 'A student ID has already been submitted for this account. Refresh the verification status to see its latest state.';
    case 'VALIDATION_ERROR':
      return 'Enter a student ID between 1 and 100 characters.';
    case 'INVALID_TOKEN':
    case 'UNAUTHENTICATED':
      return 'Your session has expired. Sign in again to continue.';
    default:
      if (error?.isNetworkError || error?.status === 0) {
        return 'We could not connect to the verification service. Check your connection and try again.';
      }
      return 'We could not complete student verification. Please try again later.';
  }
}

function getStudentIdStatus(status) {
  switch (status) {
    case 'pending':
      return { label: 'Pending review', badge: 'bg-info', detail: 'Your student ID was submitted and is waiting for review.' };
    case 'verified':
      return { label: 'Verified', badge: 'bg-ok', detail: 'Your student ID has been verified.' };
    case 'rejected':
      return { label: 'Not verified', badge: 'bg-danger', detail: 'Your student ID was not verified. Contact Knights Delivery support for help.' };
    default:
      return { label: 'Not submitted', badge: 'bg-navy', detail: 'Submit your student ID to start verification.' };
  }
}

export default function ProfilePage({ state, onUpdate, onSignOut }) {
  const { user, dark, push, orderUpdates, orders = [] } = state;
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(user.fullName);
  const [editPhone, setEditPhone] = useState(() => formatPhilippineMobileNumber(user.phone || ''));
  const [phoneError, setPhoneError] = useState('');
  const [openFaq, setOpenFaq] = useState(null);
  const [verification, setVerification] = useState(null);
  const [verificationLoading, setVerificationLoading] = useState(true);
  const [verificationError, setVerificationError] = useState('');
  const [studentId, setStudentId] = useState('');
  const [submittingStudentId, setSubmittingStudentId] = useState(false);
  const [submissionError, setSubmissionError] = useState('');

  async function loadVerification(isActive = () => true) {
    setVerificationLoading(true);
    setVerificationError('');
    try {
      const result = await getStudentVerification();
      if (isActive()) setVerification(result);
    } catch (error) {
      if (isActive()) setVerificationError(getVerificationErrorMessage(error));
    } finally {
      if (isActive()) setVerificationLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    loadVerification(() => active);
    return () => { active = false; };
  }, []);

  function saveProfile() {
    const phoneDigits = editPhone.replace(/\D/g, '');
    if (phoneDigits.length > 0 && phoneDigits.length !== 10) {
      setPhoneError('Please enter a valid mobile phone number.');
      return;
    }

    const formattedPhone = phoneDigits ? `+63 ${formatPhilippineMobileNumber(editPhone)}` : '';
    onUpdate({ user: { ...user, fullName: editName, phone: formattedPhone } });
    setEditing(false);
  }

  async function handleStudentIdSubmit(event) {
    event.preventDefault();
    const trimmedStudentId = studentId.trim();
    if (!trimmedStudentId || trimmedStudentId.length > 100) {
      setSubmissionError('Enter a student ID between 1 and 100 characters.');
      return;
    }

    setSubmittingStudentId(true);
    setSubmissionError('');
    try {
      const updatedVerification = await submitStudentId(trimmedStudentId);
      setVerification(updatedVerification);
      setStudentId('');
    } catch (error) {
      setSubmissionError(getVerificationErrorMessage(error));
    } finally {
      setSubmittingStudentId(false);
    }
  }

  const studentIdStatus = getStudentIdStatus(verification?.studentIdStatus);
  const canSubmitStudentId = verification?.emailVerified
    && verification.gboxDomainConfigured
    && verification.gboxEmailMatches
    && verification.studentIdStatus === 'not_submitted';

  const initials = user.fullName.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();

  return (
    <section className="page active" id="page-profile">
      <div className="profilegrid">
        {/* Profile hero */}
        <div className="profilehero">
          <div className="avatar" style={{ width: 88, height: 88, fontSize: 30 }}>{initials}</div>
          <div className="grow">
            <h2>{user.fullName}</h2>
            <p>Student · Ateneo de Naga University</p>
            <div className="chips">
              <span className="pchip"><i className="fa-solid fa-envelope" /><span>{user.email}</span></span>
              <span className="pchip"><i className="fa-solid fa-phone" /><span>{user.phone}</span></span>
            </div>
          </div>
          <button className="editbtn" onClick={() => setEditing(e => !e)} type="button">
            <i className="fa-solid fa-pen" />Edit profile
          </button>
        </div>

        {/* Edit form */}
        {editing && (
          <div className="panel" id="pfEditPanel">
            <div className="panel-head"><h2>My information</h2></div>
            <div className="field"><label>Full name</label><input className="input" value={editName} onChange={e => setEditName(e.target.value)} /></div>
            <div className="field">
              <label>Mobile phone number</label>
              <div className="inputwrap">
                <span className="lead phone-prefix" aria-hidden="true">+63</span>
                <input className="input has-lead" type="tel" inputMode="tel" placeholder="917 123 4567"
                  value={editPhone}
                  onChange={e => {
                    setEditPhone(formatPhilippineMobileNumber(e.target.value));
                    setPhoneError('');
                  }}
                  maxLength={16} autoComplete="tel" />
              </div>
              {phoneError && <p role="alert" style={{ color: '#ef4444', fontSize: 13, fontWeight: 700, marginTop: 6 }}>{phoneError}</p>}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
              <button className="btn btn-primary btn-sm" onClick={saveProfile} style={{ flex: 1, width: 'auto' }} type="button">Save changes</button>
              <button className="btn btn-soft" onClick={() => setEditing(false)} style={{ flex: 1 }} type="button">Cancel</button>
            </div>
          </div>
        )}

        <div className="panel">
          <div className="panel-head"><h2>Student verification</h2></div>
          <p className="smallnote" style={{ textAlign: 'left', marginTop: 0 }}>
            Confirm your school email and submit your student ID. Your ID is stored securely; only its last four characters are shown here.
          </p>

          {verificationLoading ? (
            <p role="status" className="verification-note"><i className="fa-solid fa-spinner fa-spin" /> Checking your verification status...</p>
          ) : verificationError ? (
            <div>
              <p role="alert" className="verification-error">{verificationError}</p>
              <button className="btn btn-soft btn-sm" type="button" onClick={() => loadVerification()}>
                Check again
              </button>
            </div>
          ) : verification && (
            <>
              <div className="mrowz verification-row">
                <span className="mic"><i className="fa-solid fa-envelope" /></span>
                <div className="grow">
                  <b>Email confirmation</b>
                  <small>{user.email} · {verification.emailVerified ? 'Confirmed' : 'Not confirmed'}</small>
                </div>
                <span className={`badge ${verification.emailVerified ? 'bg-ok' : 'bg-yellow'}`}>
                  {verification.emailVerified ? 'Confirmed' : 'Action needed'}
                </span>
              </div>
              <div className="mrowz verification-row">
                <span className="mic"><i className="fa-solid fa-school" /></span>
                <div className="grow">
                  <b>School email</b>
                  <small>
                    {!verification.gboxDomainConfigured
                      ? 'Verification setup is not available yet.'
                      : verification.gboxEmailMatches
                        ? 'Matches the approved school email domain.'
                        : 'Does not match the approved school email domain.'}
                  </small>
                </div>
                <span className={`badge ${verification.gboxEmailMatches ? 'bg-ok' : 'bg-yellow'}`}>
                  {!verification.gboxDomainConfigured ? 'Not configured' : verification.gboxEmailMatches ? 'Matched' : 'Not matched'}
                </span>
              </div>
              <div className="mrowz verification-row">
                <span className="mic"><i className="fa-solid fa-id-card" /></span>
                <div className="grow">
                  <b>Student ID</b>
                  <small>
                    {studentIdStatus.detail}
                    {verification.studentIdLastFour && ` ID ending in ${verification.studentIdLastFour}.`}
                  </small>
                </div>
                <span className={`badge ${studentIdStatus.badge}`}>{studentIdStatus.label}</span>
              </div>

              {verification.studentIdStatus === 'not_submitted' && (
                <form onSubmit={handleStudentIdSubmit}>
                  <div className="field">
                    <label htmlFor="student-verification-id">Student ID</label>
                    <input
                      className="input"
                      id="student-verification-id"
                      type="text"
                      value={studentId}
                      onChange={event => {
                        setStudentId(event.target.value);
                        setSubmissionError('');
                      }}
                      maxLength={100}
                      autoComplete="off"
                      disabled={!canSubmitStudentId || submittingStudentId}
                    />
                  </div>
                  {!verification.emailVerified && (
                    <p className="verification-note">Confirm your email using the link sent to your inbox before submitting your student ID.</p>
                  )}
                  {verification.emailVerified && !verification.gboxDomainConfigured && (
                    <p className="verification-note">Student ID submissions will be available once the school email domain is configured.</p>
                  )}
                  {verification.emailVerified && verification.gboxDomainConfigured && !verification.gboxEmailMatches && (
                    <p className="verification-note">Sign in with the approved school email address to submit your student ID.</p>
                  )}
                  {submissionError && <p role="alert" className="verification-error">{submissionError}</p>}
                  <button className="btn btn-primary btn-sm" type="submit"
                    disabled={!canSubmitStudentId || !studentId.trim() || submittingStudentId}>
                    {submittingStudentId ? 'Submitting...' : 'Submit student ID'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>


        <div className="panel">
          <div className="panel-head"><h2>Preferences</h2></div>
          {[
            { icon: 'fa-bell', key: 'push', title: 'Push notifications', sub: 'Alerts for promos and news', val: push },
            { icon: 'fa-box', key: 'orderUpdates', title: 'Order updates', sub: 'Live status of your deliveries', val: orderUpdates },
            { icon: 'fa-moon', key: 'dark', title: 'Dark mode', sub: 'Easier on the eyes at night', val: dark },
          ].map(pref => (
            <div key={pref.key} className="switchline">
              <div className="sic"><i className={`fa-solid ${pref.icon}`} /></div>
              <div><b>{pref.title}</b><p>{pref.sub}</p></div>
              <Toggle on={pref.val} onChange={v => onUpdate({ [pref.key]: v })} />
            </div>
          ))}
        </div>

        {/* Help & Support — FAQs */}
        <div className="panel">
          <div className="panel-head"><h2>Help &amp; Support</h2></div>
          <div className="faq" id="faqList">
            {FAQ_ITEMS.map((faq, i) => (
              <div key={i} className={`faq-item${openFaq === i ? ' open' : ''}`}>
                <button className="faq-q" onClick={() => setOpenFaq(openFaq === i ? null : i)} type="button">
                  {faq.q}
                  <i className="fa-solid fa-chevron-down" />
                </button>
                <div className="faq-a"><p>{faq.a}</p></div>
              </div>
            ))}
          </div>
        </div>

        {/* Account */}
        <div className="panel">
          <div className="panel-head"><h2>Account</h2></div>
          <div className="mrowz">
            <span className="mic"><i className="fa-solid fa-receipt" /></span>
            <div className="grow">
              <b>Order history</b>
              <small>{orders.length} orders · ₱{orders.reduce((a, o) => a + (o.fee || 0), 0)} spent total</small>
            </div>
            <button className="minibtn" type="button">View</button>
          </div>
          <button className="dangerline" onClick={onSignOut} type="button">
            <i className="fa-solid fa-right-from-bracket" />
            <b>Sign out</b>
          </button>
          <p className="smallnote">Knights Delivery v1.0 · Ateneo de Naga University</p>
        </div>
      </div>
    </section>
  );
}
