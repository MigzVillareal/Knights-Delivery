import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../create-app.js';
import { loadConfig } from '../config/env.js';
import { createSupabaseApi } from '../services/supabase-api.js';
import { matchesGboxEmail } from '../validators/profile.validator.js';

const userId = '10000000-0000-4000-8000-000000000001';
const config = loadConfig({ NODE_ENV: 'test' });
const withServer = async (app, run) => {
  const server = app.listen(0);
  await once(server, 'listening');
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { server.close(); await once(server, 'close'); }
};

test('student verification status is caller scoped and never returns the raw student ID', async () => {
  const app = createApp(config, { supabaseApi: {
    async verifyAccessToken() { return { id: userId, email: 'student@gbox.example', emailVerified: true }; },
    async getStudentVerification() {
      return { emailVerified: true, gboxDomainConfigured: true, gboxEmailMatches: true, studentIdStatus: 'pending', studentIdLastFour: '1234', studentId: 'PRIVATE-1234' };
    }
  }});
  await withServer(app, async (url) => {
    const response = await fetch(`${url}/api/v1/profile/student-verification`, { headers: { authorization: 'Bearer caller-token' } });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.studentIdLastFour, '1234');
    assert.equal('studentId' in body.data, false);
    assert.equal(JSON.stringify(body).includes('PRIVATE-1234'), false);
  });
});

test('student ID route accepts only the ID field and cannot alter owner or verification state', async () => {
  const submissions = [];
  const app = createApp(config, { supabaseApi: {
    async verifyAccessToken() { return { id: userId, email: 'student@gbox.example', emailVerified: true }; },
    async submitStudentId(token, studentId) {
      submissions.push({ token, studentId });
      return { emailVerified: true, gboxDomainConfigured: true, gboxEmailMatches: true, studentIdStatus: 'pending', studentIdLastFour: studentId.slice(-4) };
    }
  }});
  await withServer(app, async (url) => {
    const preflight = await fetch(`${url}/api/v1/profile/student-verification`, {
      method: 'OPTIONS', headers: {
        origin: 'http://localhost:5173',
        'access-control-request-method': 'PUT',
        'access-control-request-headers': 'authorization,content-type'
      }
    });
    assert.equal(preflight.status, 204);
    assert.match(preflight.headers.get('access-control-allow-methods'), /PUT/);

    const accepted = await fetch(`${url}/api/v1/profile/student-verification`, {
      method: 'PUT', headers: { authorization: 'Bearer caller-token', 'content-type': 'application/json' },
      body: JSON.stringify({ studentId: ' SID-1234 ' })
    });
    assert.equal(accepted.status, 202);
    assert.deepEqual(submissions, [{ token: 'caller-token', studentId: 'SID-1234' }]);

    const denied = await fetch(`${url}/api/v1/profile/student-verification`, {
      method: 'PUT', headers: { authorization: 'Bearer caller-token', 'content-type': 'application/json' },
      body: JSON.stringify({ studentId: 'SID-9999', userId: 'other-user', status: 'verified' })
    });
    assert.equal(denied.status, 422);
    assert.equal(submissions.length, 1);
  });
});

test('unverified account error from the authoritative student ID RPC maps to 403', async () => {
  const api = createSupabaseApi({ supabaseUrl: 'https://project.example.test', supabasePublishableKey: 'publishable-key' }, async () =>
    Response.json({ code: 'P0001', message: 'STUDENT_EMAIL_NOT_VERIFIED' }, { status: 400 })
  );
  await assert.rejects(() => api.submitStudentId('user-token', 'SID-1'), (error) =>
    error.status === 403 && error.code === 'EMAIL_VERIFICATION_REQUIRED');
});

test('verified auth email is returned from Supabase and exact domains reject lookalike suffixes', async () => {
  const api = createSupabaseApi({ supabaseUrl: 'https://project.example.test', supabasePublishableKey: 'publishable-key' }, async () =>
    Response.json({ id: userId, email: 'person@gbox.example.evil', email_confirmed_at: '2026-01-01T00:00:00Z' })
  );
  const user = await api.verifyAccessToken('user-token');
  assert.equal(user.emailVerified, true);
  assert.equal(matchesGboxEmail(user.email, 'gbox.example'), false);
  assert.equal(matchesGboxEmail('Student@GBOX.example', 'gbox.example'), true);
  assert.equal(matchesGboxEmail('student@sub.gbox.example', 'gbox.example'), false);
  assert.equal(matchesGboxEmail('student@gbox.example.evil', 'gbox.example'), false);
  assert.equal(matchesGboxEmail('student@@gbox.example', 'gbox.example'), false);
});

test('student ID RPC accepts no caller identity or verification-status input', async () => {
  let body;
  const api = createSupabaseApi({ supabaseUrl: 'https://project.example.test', supabasePublishableKey: 'publishable-key' }, async (_url, options) => {
    body = JSON.parse(options.body);
    return Response.json({ studentIdStatus: 'pending' });
  });
  await api.submitStudentId('user-token', 'SID-1234');
  assert.deepEqual(body, { p_student_id: 'SID-1234' });
});
