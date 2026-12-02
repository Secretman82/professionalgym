/* ProGym website — shared behaviour (kept tiny on purpose). */
document.addEventListener('click', (e) => {
  const t = e.target.closest('.toc-btn');
  if (!t) return;
  const menu = document.getElementById('menu');
  if (!menu) return;
  const open = menu.getAttribute('aria-hidden') === 'true';
  menu.setAttribute('aria-hidden', String(!open));
  t.setAttribute('aria-expanded', String(open));
});
