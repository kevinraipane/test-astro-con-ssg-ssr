const form = document.getElementById('admin-login-form');
const idInput = document.getElementById('login-identificador');
const passInput = document.getElementById('login-password');
const idError = document.getElementById('login-identificador-error');
const passError = document.getElementById('login-password-error');
const alertBox = document.getElementById('login-alert');
const toggleBtn = document.getElementById('toggle-password');
const submitBtn = document.getElementById('login-submit');

const setFieldError = (input, errEl, msg) => {
  if (!input || !errEl) return;
  if (msg) {
    input.setAttribute('aria-invalid', 'true');
    errEl.textContent = msg;
    errEl.removeAttribute('hidden');
  } else {
    input.removeAttribute('aria-invalid');
    errEl.textContent = '';
    errEl.setAttribute('hidden', '');
  }
};

const setAlert = (msg) => {
  if (!alertBox) return;
  alertBox.textContent = msg;
  alertBox.toggleAttribute('hidden', !msg);
};

toggleBtn?.addEventListener('click', () => {
  if (!passInput) return;
  const show = passInput.type === 'password';
  passInput.type = show ? 'text' : 'password';
  toggleBtn.setAttribute('aria-pressed', String(show));
  toggleBtn.textContent = show ? 'Ocultar' : 'Mostrar';
});

idInput?.addEventListener('input', () => setFieldError(idInput, idError, ''));
passInput?.addEventListener('input', () => setFieldError(passInput, passError, ''));

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!idInput || !passInput || !submitBtn) return;

  setAlert('');
  setFieldError(idInput, idError, '');
  setFieldError(passInput, passError, '');

  const identificador = idInput.value.trim();
  const password = passInput.value;
  let firstInvalid = null;

  if (identificador.length < 3) {
    setFieldError(idInput, idError, 'Ingresá tu identificador (mínimo 3 caracteres).');
    firstInvalid = idInput;
  }
  if (password.length < 1) {
    setFieldError(passInput, passError, 'Ingresá tu contraseña.');
    firstInvalid ??= passInput;
  }
  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Verificando...';
  let redirected = false;

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identificador, password }),
    });

    if (res.ok) {
      redirected = true;
      window.location.replace('/admin');
      return;
    }

    const body = await res.json().catch(() => null);
    const fields = body?.error?.fields;
    if (fields?.identificador) {
      setFieldError(idInput, idError, fields.identificador);
      firstInvalid = idInput;
    }
    if (fields?.password) {
      setFieldError(passInput, passError, fields.password);
      firstInvalid ??= passInput;
    }
    if (firstInvalid) firstInvalid.focus();
    else setAlert(body?.error?.message || 'No se pudo iniciar sesión. Revisá tus credenciales.');
  } catch {
    setAlert('No se pudo conectar con el servidor. Intentá nuevamente.');
  } finally {
    if (!redirected) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Iniciar sesión';
    }
  }
});
