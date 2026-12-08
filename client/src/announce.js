// Anuncios para lectores de pantalla (región aria-live).
export function announce(msg) {
  const live = document.getElementById('live');
  if (!live) return;
  live.textContent = '';
  setTimeout(() => (live.textContent = msg), 30);
}
