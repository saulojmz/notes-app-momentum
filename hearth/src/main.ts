import './app.css';
import { startApp } from './core/app';

const canvas = document.getElementById('stage') as HTMLCanvasElement;

startApp(canvas).catch(err => {
  console.error(err);
  const box = document.createElement('div');
  box.setAttribute('role', 'alert');
  box.style.cssText = 'position:fixed;inset:0;z-index:99;display:grid;place-content:center;gap:12px;padding:32px;text-align:center;background:#0b0706;color:#eadfce;font:18px/1.5 Georgia,serif';
  const gl = document.createElement('canvas').getContext('webgl2');
  box.textContent = gl
    ? `Hearth couldn’t start: ${err instanceof Error ? err.message : String(err)}`
    : 'Hearth needs WebGL 2 to draw the room. Turn on hardware acceleration in your browser, or try another browser.';
  document.body.appendChild(box);
});
