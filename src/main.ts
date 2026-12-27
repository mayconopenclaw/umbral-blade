import './style.css';
import { Game } from './core/Game';

const canvasHost = document.getElementById('app');
if (!canvasHost) throw new Error('Elemento #app não encontrado');

const uiHost = document.createElement('div');
uiHost.id = 'ui-root';
document.body.appendChild(uiHost);

try {
  const game = new Game(uiHost, canvasHost);
  game.start();
} catch (error) {
  console.error(error);
  uiHost.innerHTML = `
    <div style="position:fixed;inset:0;display:grid;place-items:center;padding:24px;text-align:center;background:#05070f;color:#e9f1ff;z-index:99;font-family:system-ui,sans-serif">
      <div>
        <h1 style="font-size:22px;letter-spacing:.08em;text-transform:uppercase;margin:0 0 10px">WebGL indisponível</h1>
        <p style="color:#8c9ab8;font-size:13px;max-width:440px;margin:0 auto 14px">Não foi possível inicializar o renderizador 3D neste navegador/dispositivo.</p>
        <pre style="font-size:11px;color:#ff8fa8;white-space:pre-wrap;max-width:560px">${String(error)}</pre>
      </div>
    </div>`;
}
