const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MailService } = require('../dist/mail/mail.service');

test('HTTPS notifications handle success, rejection, timeout and missing sender', async () => {
  const originalFetch = global.fetch;
  const config = { RESEND_API_KEY: 'test-only', MAIL_FROM: 'Test <test@example.com>' };
  const service = new MailService({ get: (key, fallback) => config[key] ?? fallback });
  try {
    global.fetch = async (url, options) => {
      assert.equal(url, 'https://api.resend.com/emails');
      assert.equal(options.headers.Authorization, 'Bearer test-only');
      assert.deepEqual(JSON.parse(options.body).to, ['recipient@example.com']);
      return { ok: true };
    };
    assert.equal((await service.sendLoginAlert('recipient@example.com')).sent, true);
    global.fetch = async () => ({ ok: false, status: 429 });
    assert.equal((await service.sendLoginAlert('recipient@example.com')).sent, false);
    global.fetch = async () => { throw new Error('timeout'); };
    assert.equal((await service.sendLoginAlert('recipient@example.com')).sent, false);
    delete config.MAIL_FROM;
    global.fetch = async () => { assert.fail('must not send without configured sender'); };
    assert.equal((await service.sendLoginAlert('recipient@example.com')).sent, false);
  } finally {
    global.fetch = originalFetch;
  }
});
