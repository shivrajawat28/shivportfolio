import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

function getPreviewAllowedHosts(): string[] {
  const hosts: string[] = [];
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    try {
      const parsed = new URL(appUrl);
      if (parsed.hostname) {
        hosts.push(parsed.hostname);
      }
    } catch {
      // Ignore malformed optional APP_URL
    }
  }
  return hosts;
}

/**
 * In reverse-proxied preview environments (e.g. Cloud Run / nginx over HTTPS),
 * two issues can affect Vite's client HMR handshake:
 * 1. Empty `importMetaUrl.port` produces `hostname:/` in `socketHost`.
 * 2. A brief proxy warmup on first load can close the initial WebSocket before
 *    opening, causing Vite's fallback to try unreachable `directSocketHost`
 *    (`localhost`) or throw an unhandled rejection.
 *
 * This dev-only transform cleanly normalizes empty ports and performs a bounded
 * same-origin reconnect (max 2 retries with backoff) on transient pre-open closes.
 */
function previewHmrGracefulRecoveryPlugin(): Plugin {
  return {
    name: 'preview-hmr-graceful-recovery',
    apply: 'serve',
    enforce: 'post',
    transform(code, id) {
      if (!id.replace(/\\/g, '/').endsWith('vite/dist/client/client.mjs')) {
        return null;
      }

      const targetSnippet =
        'const socketHost = `${__HMR_HOSTNAME__ || importMetaUrl.hostname}:${hmrPort || importMetaUrl.port}${__HMR_BASE__}`;';
      const normalizedHostSnippet =
        'const resolvedHmrPort = hmrPort || importMetaUrl.port;\nconst socketHost = `${__HMR_HOSTNAME__ || importMetaUrl.hostname}${resolvedHmrPort ? `:${resolvedHmrPort}` : ""}${__HMR_BASE__}`;';

      const originalConnectBlock = `let wsTransport = createWebSocketModuleRunnerTransport({
\t\tcreateConnection: () => new WebSocket(\`\${socketProtocol}://\${socketHost}?token=\${wsToken}\`, "vite-hmr"),
\t\tpingInterval: hmrTimeout
\t});
\treturn {
\t\tasync connect(handlers) {
\t\t\ttry {
\t\t\t\tawait wsTransport.connect(handlers);
\t\t\t} catch (e) {
\t\t\t\tif (!hmrPort) {
\t\t\t\t\twsTransport = createWebSocketModuleRunnerTransport({
\t\t\t\t\t\tcreateConnection: () => new WebSocket(\`\${socketProtocol}://\${directSocketHost}?token=\${wsToken}\`, "vite-hmr"),
\t\t\t\t\t\tpingInterval: hmrTimeout
\t\t\t\t\t});
\t\t\t\t\ttry {
\t\t\t\t\t\tawait wsTransport.connect(handlers);
\t\t\t\t\t\tconsole.info("[vite] Direct websocket connection fallback. Check out https://vite.dev/config/server-options.html#server-hmr to remove the previous connection error.");
\t\t\t\t\t} catch (e) {
\t\t\t\t\t\tif (e instanceof Error && e.message.includes("WebSocket closed without opened.")) {
\t\t\t\t\t\t\tconst currentScriptHostURL = new URL(import.meta.url);
\t\t\t\t\t\t\tconst currentScriptHost = currentScriptHostURL.host + currentScriptHostURL.pathname.replace(/@vite\\/client$/, "");
\t\t\t\t\t\t\tconsole.error(\`[vite] failed to connect to websocket.
your current setup:
  (browser) \${currentScriptHost} <--[HTTP]--> \${serverHost} (server)\\n  (browser) \${socketHost} <--[WebSocket (failing)]--> \${directSocketHost} (server)\\nCheck out your Vite / network configuration and https://vite.dev/config/server-options.html#server-hmr .\`);
\t\t\t\t\t\t}
\t\t\t\t\t}
\t\t\t\t\treturn;
\t\t\t\t}
\t\t\t\tconsole.error(\`[vite] failed to connect to websocket (\${e}). \`);
\t\t\t\tthrow e;
\t\t\t}
\t\t},`;

      const patchedConnectBlock = `const createPrimaryWsTransport = () => createWebSocketModuleRunnerTransport({
\t\tcreateConnection: () => new WebSocket(\`\${socketProtocol}://\${socketHost}?token=\${wsToken}\`, "vite-hmr"),
\t\tpingInterval: hmrTimeout
\t});
\tlet wsTransport = createPrimaryWsTransport();
\treturn {
\t\tasync connect(handlers) {
\t\t\ttry {
\t\t\t\tawait wsTransport.connect(handlers);
\t\t\t} catch (initialError) {
\t\t\t\tif (!hmrPort) {
\t\t\t\t\t// Bounded recovery for transient reverse-proxy startup drops before falling back
\t\t\t\t\tconst retryDelaysMs = [800, 1600];
\t\t\t\t\tfor (const delayMs of retryDelaysMs) {
\t\t\t\t\t\tawait new Promise((resolve) => setTimeout(resolve, delayMs));
\t\t\t\t\t\twsTransport = createPrimaryWsTransport();
\t\t\t\t\t\ttry {
\t\t\t\t\t\t\tawait wsTransport.connect(handlers);
\t\t\t\t\t\t\treturn;
\t\t\t\t\t\t} catch {
\t\t\t\t\t\t\t// Continue to next bounded attempt or final diagnostic
\t\t\t\t\t\t}
\t\t\t\t\t}
\t\t\t\t\tif (importMetaUrl.hostname === "localhost" || importMetaUrl.hostname === "127.0.0.1") {
\t\t\t\t\t\twsTransport = createWebSocketModuleRunnerTransport({
\t\t\t\t\t\t\tcreateConnection: () => new WebSocket(\`\${socketProtocol}://\${directSocketHost}?token=\${wsToken}\`, "vite-hmr"),
\t\t\t\t\t\t\tpingInterval: hmrTimeout
\t\t\t\t\t\t});
\t\t\t\t\t\ttry {
\t\t\t\t\t\t\tawait wsTransport.connect(handlers);
\t\t\t\t\t\t\tconsole.info("[vite] Direct websocket connection fallback.");
\t\t\t\t\t\t\treturn;
\t\t\t\t\t\t} catch {
\t\t\t\t\t\t\t// Fall through to persistent diagnostic below
\t\t\t\t\t\t}
\t\t\t\t\t}
\t\t\t\t\tconsole.warn("[vite] WebSocket HMR connection could not be established after proxy recovery attempts.", initialError);
\t\t\t\t\treturn;
\t\t\t\t}
\t\t\t\tconsole.error(\`[vite] failed to connect to websocket (\${initialError}). \`);
\t\t\t}
\t\t},`;

      let next = code;
      if (next.includes(targetSnippet)) {
        next = next.replace(targetSnippet, normalizedHostSnippet);
      }
      if (next.includes(originalConnectBlock)) {
        next = next.replace(originalConnectBlock, patchedConnectBlock);
      }
      return next === code ? null : { code: next, map: null };
    },
  };
}

export default defineConfig(() => {
  const previewAllowedHosts = getPreviewAllowedHosts();

  return {
    plugins: [
      react(),
      tailwindcss(),
      previewHmrGracefulRecoveryPlugin(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const baseDir = import.meta.dirname || __dirname;
          const distDir = path.resolve(baseDir, 'dist');
          const srcAssets = path.resolve(baseDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname || __dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/motion/')) {
              return 'vendor-motion';
            }
            if (id.includes('node_modules/lucide-react/')) {
              return 'vendor-icons';
            }
            if (id.includes('node_modules/firebase/')) {
              return 'vendor-firebase';
            }
          },
        },
      },
    },
    server: {
      ...(previewAllowedHosts.length > 0
        ? { allowedHosts: previewAllowedHosts }
        : {}),
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
