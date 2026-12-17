import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createServer as createViteServer, type ViteDevServer } from 'vite';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { HeroSection } from '../../components/HeroSection.tsx';
import { DEFAULT_PROFILE } from '../../constants/portfolioDefaults.ts';

describe('Vite WebSocket & HMR middlewareMode Integration', () => {
  let prevDisableHmr: string | undefined;
  let tempRoot: string;
  let vite: ViteDevServer;
  let httpServer: http.Server;
  let baseUrl: string;
  let port: number;
  let wsToken: string;
  let clientCode: string;

  beforeAll(async () => {
    prevDisableHmr = process.env.DISABLE_HMR;
    delete process.env.DISABLE_HMR;

    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vite-hmr-verify-'));
    fs.writeFileSync(
      path.join(tempRoot, 'index.html'),
      '<!doctype html><html><body><div id="app"></div><script type="module" src="/entry.js"></script></body></html>'
    );
    fs.writeFileSync(
      path.join(tempRoot, 'mod.js'),
      'export const value = 1;\nif (import.meta.hot) { import.meta.hot.accept(); }\n'
    );
    fs.writeFileSync(
      path.join(tempRoot, 'entry.js'),
      'import { value } from "/mod.js";\nconsole.log(value);\n'
    );

    const app = express();
    httpServer = http.createServer(app);
    await new Promise<void>((resolve) =>
      httpServer.listen(0, '127.0.0.1', resolve)
    );
    port = (httpServer.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;

    vite = await createViteServer({
      root: tempRoot,
      configFile: path.resolve(process.cwd(), 'vite.config.ts'),
      server: {
        middlewareMode: true,
        port,
        hmr: true,
        watch: {},
        ws: { server: httpServer },
      },
      appType: 'spa',
      optimizeDeps: { noDiscovery: true },
    });

    app.use(vite.middlewares);

    const res = await fetch(`${baseUrl}/@vite/client`);
    expect(res.status).toBe(200);
    clientCode = await res.text();
    const tokenMatch = clientCode.match(/const wsToken = "([^"]+)";/);
    expect(tokenMatch?.[1]).toBeTruthy();
    wsToken = tokenMatch![1];
  });

  afterAll(async () => {
    if (prevDisableHmr !== undefined) {
      process.env.DISABLE_HMR = prevDisableHmr;
    } else {
      delete process.env.DISABLE_HMR;
    }
    await vite?.close();
    await new Promise<void>((resolve) => httpServer?.close(() => resolve()));
    if (tempRoot) {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it('configures @vite/client with same-origin socket host (no port 24678) and safe empty-port formatting', () => {
    expect(clientCode).toContain('const hmrPort = null;');
    expect(clientCode).not.toContain('const hmrPort = 24678;');
    expect(clientCode).toContain('const resolvedHmrPort = hmrPort || importMetaUrl.port;');
    expect(clientCode).toContain('${resolvedHmrPort ? `:${resolvedHmrPort}` : ""}');
    expect(clientCode).toContain('const retryDelaysMs = [800, 1600];');
    expect(clientCode).not.toContain('throw e;');
  });

  it('rejects WebSocket upgrade requests with an invalid token when Origin is present', async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const req = http.request(`${baseUrl}/?token=wrong-token`, {
        headers: {
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          Host: `127.0.0.1:${port}`,
          Origin: 'https://malicious.example',
          'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
          'Sec-WebSocket-Version': '13',
          'Sec-WebSocket-Protocol': 'vite-hmr',
        },
      });
      req.on('upgrade', () => reject(new Error('Expected rejection')));
      req.on('response', (res) => resolve(res.statusCode || 0));
      req.on('error', reject);
      req.end();
    });

    expect(status).toBe(400);
  });

  it('connects cleanly over WebSocket and delivers real HMR update frames when a module changes', async () => {
    await vite.transformRequest('/mod.js');

    const messages: Array<{ type: string; updates?: unknown[] }> = [];

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/?token=${wsToken}`, 'vite-hmr');
      const timeout = setTimeout(() => {
        ws.close();
        reject(new Error(`Timed out waiting for HMR update. Received: ${JSON.stringify(messages)}`));
      }, 6000);

      ws.addEventListener('message', (evt) => {
        const parsed = JSON.parse(String(evt.data));
        messages.push(parsed);

        if (parsed.type === 'connected') {
          fs.writeFileSync(
            path.join(tempRoot, 'mod.js'),
            'export const value = 2;\nif (import.meta.hot) { import.meta.hot.accept(); }\n'
          );
        } else if (parsed.type === 'update') {
          clearTimeout(timeout);
          ws.close(1000);
          resolve();
        }
      });

      ws.addEventListener('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    expect(messages.some((m) => m.type === 'connected')).toBe(true);
    const updateMsg = messages.find((m) => m.type === 'update');
    expect(updateMsg).toBeTruthy();
    expect(Array.isArray(updateMsg?.updates)).toBe(true);
  });
});

describe('HeroSection Responsive Navigation Markup', () => {
  it('renders identical desktop navigation and responsive mobile header with accessible hamburger button', () => {
    const html = renderToStaticMarkup(
      React.createElement(HeroSection, {
        about: null,
        onNavigateSection: () => {},
        onOpenResume: () => {},
      })
    );

    // Desktop nav preserved cleanly (hidden below md, horizontal flex on md+)
    expect(html).toContain('aria-label="Primary navigation"');
    expect(html).toContain('hidden md:flex items-center justify-between');
    for (const label of ['About', 'Expertise', 'Projects', 'Journey', 'Resume', 'Contact']) {
      expect(html).toContain(label);
    }

    // Mobile header bar (< md) shows branding on left and 44x44 hamburger button on right
    expect(html).toContain('flex md:hidden items-center justify-between');
    expect(html).toContain(DEFAULT_PROFILE.name);
    expect(html).toContain('aria-label="Open navigation menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="mobile-navigation-overlay"');
    expect(html).toContain('w-11 h-11');

    // Bottom hero row prevents 320px/360px flex overflow with ContactButton
    expect(html).toContain('min-w-0 flex-1');
    expect(html).toContain('px-5 py-3 sm:px-10');
  });
});
