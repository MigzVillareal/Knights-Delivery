const toProfile = (row, userId) => ({
  id: row?.id || userId,
  displayName: row?.display_name ?? null,
  phone: row?.phone ?? null,
  createdAt: row?.created_at ?? null,
  updatedAt: row?.updated_at ?? null
});

export const getOwnProfile = async (supabaseApi, userId, token) => {
  const row = await supabaseApi.getProfile(userId, token);
  return toProfile(row, userId);
};

export const updateOwnProfile = async (supabaseApi, userId, token, update) => {
  const row = await supabaseApi.saveProfile(userId, token, update);
  return toProfile(row, userId);
};

const toStudentVerification = (status) => ({
  emailVerified: status.emailVerified === true,
  gboxDomainConfigured: status.gboxDomainConfigured === true,
  gboxEmailMatches: status.gboxEmailMatches === true,
  studentIdStatus: status.studentIdStatus || 'not_submitted',
  studentIdLastFour: status.studentIdLastFour ?? null,
  submittedAt: status.submittedAt ?? null
});

export const getOwnStudentVerification = async (supabaseApi, _userId, token) =>
  toStudentVerification(await supabaseApi.getStudentVerification(token));

export const submitOwnStudentId = async (supabaseApi, _userId, token, _email, _emailVerified, studentId) =>
  toStudentVerification(await supabaseApi.submitStudentId(token, studentId));
