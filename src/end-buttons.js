/* Last step (Download): "Start a new set" and "Exit" buttons. */
function addEndButtons() {
  const anchor = document.getElementById('exportMsg');         // sits inside the Download step
  if (!anchor || document.getElementById('restartBtn')) return;
  const box = document.createElement('div');
  box.id = 'endActions';
  box.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;margin:14px 0 6px';
  const make = (id, label, onClick) => {
    const b = document.createElement('button');
    b.id = id; b.type = 'button'; b.className = 'btn'; b.textContent = label; b.style.flex = '1 1 160px';
    b.addEventListener('click', onClick);
    box.appendChild(b);
  };
  // back to step 1 as a fresh page; History is kept
  make('restartBtn', '🔄 Restart', () => location.reload());
  // closing the whole app only exists in the desktop app (the phone version has no quitApp)
  if (window.api && typeof window.api.quitApp === 'function') {
    make('exitBtn', '⏻ Exit', () => {
      if (window.confirm('Exit the app?\n\nYour tickets and word sheet are saved in History.')) window.api.quitApp();
    });
  }
  anchor.insertAdjacentElement('afterend', box);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addEndButtons);
else addEndButtons();
