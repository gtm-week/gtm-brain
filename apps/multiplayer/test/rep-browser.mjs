// A short-lived loopback certificate and a fresh browser profile per rep.
// Authentication uses cookies. No user-specific routes, links or app login controls.
import { createServer } from 'node:https';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { chromium } from '@playwright/test';
export const tls = 'https://127.0.0.1:47529';
export async function repBrowser(home, headless = true) {
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      join(home, 'test.key'),
      '-out',
      join(home, 'test.crt'),
      '-days',
      '1',
      '-subj',
      '/CN=127.0.0.1',
      '-addext',
      'subjectAltName=IP:127.0.0.1',
    ],
    { stdio: 'ignore' },
  );
  const server = createServer(
    { key: readFileSync(join(home, 'test.key')), cert: readFileSync(join(home, 'test.crt')) },
    (req, res) => {
      if (
        req.headers.host !== '127.0.0.1:47529' ||
        !req.url.startsWith('/') ||
        req.url.startsWith('//')
      ) {
        res.writeHead(403);
        res.end();
        return;
      }
      const proxy = http.request(
        {
          hostname: '127.0.0.1',
          port: 47528,
          method: req.method,
          path: req.url,
          headers: { ...req.headers, host: '127.0.0.1:47528' },
        },
        (response) => {
          res.writeHead(response.statusCode, response.headers);
          response.pipe(res);
        },
      );
      proxy.on('error', () => {
        res.writeHead(502);
        res.end();
      });
      req.pipe(proxy);
    },
  );
  server.listen(47529, '127.0.0.1');
  await once(server, 'listening');
  try {
    const browser = await chromium.launch({
      headless,
      ...(process.env.GTMB_CHROMIUM
        ? { executablePath: process.env.GTMB_CHROMIUM }
        : { channel: 'chrome' }),
      args: ['--disable-background-networking'],
    });

    return { server, browser };
  } catch (error) {
    server.close();
    throw error;
  }
}
export async function repContext(browser, token, width = 1420) {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    serviceWorkers: 'block',
    viewport: { width, height: 980 },
  });
  if (token)
    await context.addCookies([
      {
        name: 'op_session',
        value: token,
        url: tls,
        httpOnly: true,
        sameSite: 'Strict',
        secure: true,
      },
    ]);

  if (token)
    await context.route('**/*', (route) =>
      new URL(route.request().url()).origin === tls ? route.continue() : route.abort(),
    );
  return context;
}
