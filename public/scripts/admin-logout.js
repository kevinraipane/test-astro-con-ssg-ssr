const logoutBtn = document.getElementById('admin-logout-btn');
const logoutAlert = document.getElementById('logout-alert');

const setLogoutError = (msg) => {
  if (!logoutAlert) return;
  logoutAlert.textContent = msg;
  logoutAlert.toggleAttribute('hidden', !msg);
};

logoutBtn?.addEventListener('click', async () => {
  setLogoutError('');
  logoutBtn.disabled = true;
  logoutBtn.textContent = 'Cerrando sesión...';
  let redirected = false;

  try {
    const res = await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    if (res.ok) {
      redirected = true;
      window.location.replace('/admin');
      return;
    }
    setLogoutError('No se pudo cerrar la sesión. Intentá nuevamente.');
  } catch {
    setLogoutError('Error de conexión al cerrar la sesión.');
  } finally {
    if (!redirected) {
      logoutBtn.disabled = false;
      logoutBtn.textContent = 'Cerrar sesión';
    }
  }
});
