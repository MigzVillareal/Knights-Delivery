const ALLOWED_FIELDS = new Set(['displayName', 'phone']);
const STUDENT_ID_FIELDS = new Set(['studentId']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export const validateStudentIdSubmission = (body) => {
  if (!isObject(body)) return { error: 'Request body must be a JSON object.' };
  const unexpected = Object.keys(body).find((field) => !STUDENT_ID_FIELDS.has(field));
  if (unexpected) return { error: `Field "${unexpected}" cannot be submitted.` };
  if (typeof body.studentId !== 'string') return { error: 'studentId must be text.' };
  const studentId = body.studentId.trim();
  if (!studentId || studentId.length > 100) return { error: 'studentId must contain 1 to 100 characters.' };
  return { value: { studentId } };
};

export const matchesGboxEmail = (email, configuredDomain) => {
  if (typeof email !== 'string' || typeof configuredDomain !== 'string' || !configuredDomain) return false;
  const normalizedEmail = email.trim().toLowerCase();
  const atIndex = normalizedEmail.lastIndexOf('@');
  if (atIndex < 1 || normalizedEmail.indexOf('@') !== atIndex) return false;
  return normalizedEmail.slice(atIndex + 1) === configuredDomain.toLowerCase();
};

export const validateProfileUpdate = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object.' };
  }

  const keys = Object.keys(body);
  if (keys.length === 0) return { error: 'At least one profile field is required.' };
  const unexpected = keys.find((key) => !ALLOWED_FIELDS.has(key));
  if (unexpected) return { error: `Field "${unexpected}" cannot be updated.` };

  const update = {};
  if ('displayName' in body) {
    if (body.displayName !== null && (typeof body.displayName !== 'string' || body.displayName.length > 120)) {
      return { error: 'displayName must be a string up to 120 characters or null.' };
    }
    update.display_name = body.displayName?.trim() || null;
  }
  if ('phone' in body) {
    if (body.phone !== null && (typeof body.phone !== 'string' || body.phone.length > 32)) {
      return { error: 'phone must be a string up to 32 characters or null.' };
    }
    update.phone = body.phone?.trim() || null;
  }
  return { value: update };
};
