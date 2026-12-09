// Rate limits must be per visitor. Behind Render's Cloudflare, req.ip is a Cloudflare
// server, so the visitor's address is taken from CF-Connecting-IP there.
const express = require('express');
const request = require('supertest');
const rateLimit = require('express-rate-limit');
const { clientIpHeader, clientIpFromHeader } = require('../../src/app');

const saved = {};
beforeEach(() => { for (const k of ['RENDER', 'CLIENT_IP_HEADER']) saved[k] = process.env[k]; });
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});

// A tiny app wired like the real one: trust proxy, then the header middleware, then a limiter.
function makeApp(header) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(clientIpFromHeader(header));
  app.use(rateLimit({ windowMs: 60000, max: 60, standardHeaders: true, legacyHeaders: false }));
  app.get('/ip', (req, res) => res.json({ ip: req.ip }));
  return app;
}
const get = (app, headers = {}) => request(app).get('/ip').set(headers);

describe('which header holds the visitor IP', () => {
  test('CF-Connecting-IP on Render, nothing elsewhere, CLIENT_IP_HEADER overrides both', () => {
    delete process.env.CLIENT_IP_HEADER;
    process.env.RENDER = 'true';
    expect(clientIpHeader()).toBe('cf-connecting-ip');
    delete process.env.RENDER;
    expect(clientIpHeader()).toBe('');
    process.env.CLIENT_IP_HEADER = ' X-Real-IP ';
    expect(clientIpHeader()).toBe('x-real-ip');
    process.env.RENDER = 'true';
    process.env.CLIENT_IP_HEADER = '';
    expect(clientIpHeader()).toBe(''); // explicit opt-out wins on Render
  });
});

describe('rate limits per visitor', () => {
  test('with the header, each visitor gets their own counter and req.ip', async () => {
    const app = makeApp('cf-connecting-ip');
    const a1 = await get(app, { 'CF-Connecting-IP': '198.51.100.1' });
    const a2 = await get(app, { 'CF-Connecting-IP': '198.51.100.1' });
    const b1 = await get(app, { 'CF-Connecting-IP': '2001:db8::7' });
    expect(a1.body.ip).toBe('198.51.100.1');
    expect(b1.body.ip).toBe('2001:db8::7');
    expect(Number(a2.headers['ratelimit-remaining'])).toBe(58);
    expect(Number(b1.headers['ratelimit-remaining'])).toBe(59); // a different visitor starts fresh
  });

  test('without the setting the header is ignored, since anyone could fake it', async () => {
    const app = makeApp('');
    const a = await get(app, { 'CF-Connecting-IP': '198.51.100.1' });
    const b = await get(app, { 'CF-Connecting-IP': '198.51.100.2' });
    expect(a.body.ip).not.toBe('198.51.100.1');
    expect(Number(b.headers['ratelimit-remaining'])).toBe(58); // same caller, same counter
  });

  test('a value that is not an IP address is ignored', async () => {
    const app = makeApp('cf-connecting-ip');
    const res = await get(app, { 'CF-Connecting-IP': 'evil; DROP' });
    expect(res.body.ip).not.toBe('evil; DROP');
  });
});
