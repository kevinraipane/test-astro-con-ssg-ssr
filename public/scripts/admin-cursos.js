const DIAS_VALIDOS = new Set(['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']);
const HORA_HHMM_REGEX = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const CONTROL_CHARS_REGEX = /[\x00-\x1F\x7F]/;

const priceFormatter = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'America/Argentina/Buenos_Aires',
});

const form = document.getElementById('admin-curso-form');
const formTitle = document.getElementById('curso-form-titulo');
const cancelEditBtn = document.getElementById('curso-cancel-edit');
const resetBtn = document.getElementById('curso-reset');
const submitBtn = document.getElementById('curso-submit');
const formAlert = document.getElementById('curso-form-alert');
const formStatus = document.getElementById('curso-form-status');

const listEl = document.getElementById('admin-cursos-list');
const metaEl = document.getElementById('admin-cursos-meta');
const reloadBtn = document.getElementById('admin-cursos-reload');
const listAlert = document.getElementById('admin-list-alert');
const listStatus = document.getElementById('admin-list-status');

const deleteDialog = document.getElementById('confirm-delete-dialog');
const deleteMessage = document.getElementById('confirm-delete-message');

const fields = {
  nombre: { input: document.getElementById('curso-nombre'), error: document.getElementById('curso-nombre-error') },
  descripcion: { input: document.getElementById('curso-descripcion'), error: document.getElementById('curso-descripcion-error') },
  dias: { input: form?.querySelector('input[name="dias"]'), error: document.getElementById('curso-dias-error') },
  horaInicio: { input: document.getElementById('curso-hora-inicio'), error: document.getElementById('curso-hora-inicio-error') },
  horaFin: { input: document.getElementById('curso-hora-fin'), error: document.getElementById('curso-hora-fin-error') },
  precio: { input: document.getElementById('curso-precio'), error: document.getElementById('curso-precio-error') },
  cupoMaximo: { input: document.getElementById('curso-cupo'), error: document.getElementById('curso-cupo-error') },
  activo: { input: document.getElementById('curso-activo'), error: document.getElementById('curso-activo-error') },
};

const diaCheckboxes = Array.from(form?.querySelectorAll('input[name="dias"]') ?? []);

let cursosCache = [];
let editingId = null;
let pendingDelete = null;

const setBanner = (el, msg) => {
  if (!el) return;
  el.textContent = msg;
  el.toggleAttribute('hidden', !msg);
};

const setFieldError = (key, msg) => {
  const entry = fields[key];
  if (!entry?.error) return;
  entry.error.textContent = msg;
  entry.error.toggleAttribute('hidden', !msg);
  if (key === 'dias') {
    for (const cb of diaCheckboxes) {
      if (msg) cb.setAttribute('aria-invalid', 'true');
      else cb.removeAttribute('aria-invalid');
    }
    return;
  }
  if (!entry.input) return;
  if (msg) entry.input.setAttribute('aria-invalid', 'true');
  else entry.input.removeAttribute('aria-invalid');
};

const clearAllFieldErrors = () => {
  for (const key of Object.keys(fields)) setFieldError(key, '');
};

const toMinutos = (hhmm) => {
  const [hh = '0', mm = '0'] = hhmm.split(':');
  return Number(hh) * 60 + Number(mm);
};

const normalizeHora = (val) => (typeof val === 'string' ? val.trim().slice(0, 5) : '');

const handleUnauthorized = (res) => {
  if (res.status === 401) {
    window.location.replace('/admin');
    return true;
  }
  return false;
};

const resetFormToCreate = () => {
  editingId = null;
  form?.reset();
  if (fields.horaInicio.input) fields.horaInicio.input.value = '18:00';
  if (fields.horaFin.input) fields.horaFin.input.value = '20:00';
  if (fields.cupoMaximo.input) fields.cupoMaximo.input.value = '10';
  if (fields.activo.input) fields.activo.input.checked = true;
  clearAllFieldErrors();
  setBanner(formAlert, '');
  if (formTitle) formTitle.textContent = 'Nuevo curso';
  if (submitBtn) submitBtn.textContent = 'Crear curso';
  cancelEditBtn?.setAttribute('hidden', '');
};

const loadCursoIntoForm = (curso) => {
  editingId = curso.id;
  clearAllFieldErrors();
  setBanner(formAlert, '');
  setBanner(formStatus, '');

  if (fields.nombre.input) fields.nombre.input.value = curso.nombre;
  if (fields.descripcion.input) fields.descripcion.input.value = curso.descripcion ?? '';
  const diasSet = new Set(curso.dias ?? []);
  for (const cb of diaCheckboxes) cb.checked = diasSet.has(cb.value);
  if (fields.horaInicio.input) fields.horaInicio.input.value = normalizeHora(curso.horaInicio);
  if (fields.horaFin.input) fields.horaFin.input.value = normalizeHora(curso.horaFin);
  if (fields.precio.input) fields.precio.input.value = String(curso.precio);
  if (fields.cupoMaximo.input) fields.cupoMaximo.input.value = String(curso.cupoMaximo);
  if (fields.activo.input) fields.activo.input.checked = Boolean(curso.activo);

  if (formTitle) formTitle.textContent = `Editando: ${curso.nombre}`;
  if (submitBtn) submitBtn.textContent = 'Guardar cambios';
  cancelEditBtn?.removeAttribute('hidden');
  fields.nombre.input?.focus();
};

const readAndValidatePayload = () => {
  clearAllFieldErrors();
  const nombre = (fields.nombre.input?.value ?? '').trim();
  const descripcion = (fields.descripcion.input?.value ?? '').trim();
  const dias = diaCheckboxes.filter((cb) => cb.checked).map((cb) => cb.value);
  const horaInicio = normalizeHora(fields.horaInicio.input?.value ?? '');
  const horaFin = normalizeHora(fields.horaFin.input?.value ?? '');
  const precioRaw = (fields.precio.input?.value ?? '').trim();
  const cupoRaw = (fields.cupoMaximo.input?.value ?? '').trim();
  const precio = Number(precioRaw);
  const cupoMaximo = Number(cupoRaw);
  const activo = Boolean(fields.activo.input?.checked);

  const errors = {};
  if (CONTROL_CHARS_REGEX.test(nombre)) errors.nombre = 'El nombre contiene caracteres no permitidos.';
  else if (nombre.length < 3 || nombre.length > 80) errors.nombre = 'El nombre debe tener entre 3 y 80 caracteres.';

  if (CONTROL_CHARS_REGEX.test(descripcion)) errors.descripcion = 'La descripción no puede incluir saltos de línea ni caracteres de control.';
  else if (descripcion.length > 300) errors.descripcion = 'La descripción debe tener como máximo 300 caracteres.';

  if (dias.length < 1 || dias.some((d) => !DIAS_VALIDOS.has(d))) {
    errors.dias = 'Seleccioná al menos un día entre Lunes y Sábado.';
  }

  if (!HORA_HHMM_REGEX.test(horaInicio)) errors.horaInicio = 'Ingresá una hora de inicio válida (HH:MM).';
  else if (toMinutos(horaInicio) < 480 || toMinutos(horaInicio) > 1260) {
    errors.horaInicio = 'La hora de inicio debe estar entre 08:00 y 21:00.';
  }

  if (!HORA_HHMM_REGEX.test(horaFin)) errors.horaFin = 'Ingresá una hora de fin válida (HH:MM).';
  else if (toMinutos(horaFin) < 480 || toMinutos(horaFin) > 1320) {
    errors.horaFin = 'La hora de fin debe estar entre 08:00 y 22:00.';
  }

  if (!errors.horaInicio && !errors.horaFin) {
    const diff = toMinutos(horaFin) - toMinutos(horaInicio);
    if (diff <= 0) errors.horaFin = 'La hora de fin debe ser posterior a la de inicio.';
    else if (diff < 60 || diff > 240) errors.horaFin = 'La clase debe durar entre 1 y 4 horas.';
  }

  if (!precioRaw || !Number.isSafeInteger(precio) || precio < 5000 || precio > 500000) {
    errors.precio = 'El precio debe ser un entero entre 5.000 y 500.000.';
  }

  if (!cupoRaw || !Number.isSafeInteger(cupoMaximo) || cupoMaximo < 1 || cupoMaximo > 30) {
    errors.cupoMaximo = 'El cupo máximo debe ser un entero entre 1 y 30.';
  }

  const errorKeys = Object.keys(errors);
  if (errorKeys.length > 0) {
    for (const key of errorKeys) setFieldError(key, errors[key]);
    fields[errorKeys[0]]?.input?.focus();
    return null;
  }

  return { nombre, descripcion, dias, horaInicio, horaFin, precio, cupoMaximo, activo };
};

const createButton = (label, className, onClick) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
};

const renderCursos = (cursos, consultadoEn) => {
  if (!listEl) return;
  const activos = cursos.filter((c) => c.activo).length;
  const pausados = cursos.length - activos;
  if (metaEl) {
    const fechaTxt = consultadoEn ? ` · ${dateFormatter.format(new Date(consultadoEn))}` : '';
    metaEl.textContent = `${cursos.length} total (${activos} activos, ${pausados} pausados)${fechaTxt}`;
  }

  if (cursos.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'curso-empty';
    empty.textContent = 'Todavía no hay cursos cargados. Creá el primero desde el formulario.';
    listEl.replaceChildren(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const curso of cursos) {
    const row = document.createElement('article');
    row.className = 'curso-row';

    const head = document.createElement('div');
    head.className = 'curso-row-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'curso-row-title';

    const title = document.createElement('h3');
    title.textContent = curso.nombre;

    const badge = document.createElement('span');
    badge.className = curso.activo ? 'badge badge-ok' : 'badge badge-muted';
    badge.textContent = curso.activo ? 'Activo' : 'Pausado';

    titleWrap.append(title, badge);

    const precio = document.createElement('span');
    precio.className = 'curso-precio';
    precio.textContent = `${priceFormatter.format(curso.precio)}/mes`;

    head.append(titleWrap, precio);
    row.append(head);

    if (curso.descripcion) {
      const desc = document.createElement('p');
      desc.className = 'muted curso-row-desc';
      desc.textContent = curso.descripcion;
      row.append(desc);
    }

    const meta = document.createElement('div');
    meta.className = 'curso-meta';

    const diasEl = document.createElement('span');
    diasEl.textContent = curso.diasTexto;

    const horarioEl = document.createElement('span');
    horarioEl.className = 'mono';
    horarioEl.textContent = `${curso.horarioTexto} (${curso.duracionMinutos} min)`;

    const cupoEl = document.createElement('span');
    cupoEl.textContent = `Cupo: ${curso.cupoMaximo}`;

    meta.append(diasEl, horarioEl, cupoEl);
    row.append(meta);

    const actions = document.createElement('div');
    actions.className = 'curso-row-actions';

    const editBtn = createButton('Editar', 'btn btn-sm', () => loadCursoIntoForm(curso));
    const toggleBtn = createButton(
      curso.activo ? 'Pausar' : 'Activar',
      'btn btn-sm',
      (e) => handleToggleActivo(curso, e.currentTarget),
    );
    const deleteBtn = createButton('Eliminar', 'btn btn-sm btn-danger', () => openDeleteDialog(curso));

    actions.append(editBtn, toggleBtn, deleteBtn);
    row.append(actions);
    fragment.append(row);
  }

  listEl.replaceChildren(fragment);
};

const fetchCursos = async () => {
  if (!listEl) return;
  listEl.setAttribute('aria-busy', 'true');
  setBanner(listAlert, '');
  if (reloadBtn) reloadBtn.disabled = true;

  try {
    const res = await fetch('/api/admin/cursos', { credentials: 'same-origin' });
    if (handleUnauthorized(res)) return;
    const body = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(body?.data)) {
      setBanner(listAlert, body?.error?.message || 'No se pudo cargar el listado de cursos.');
      return;
    }
    cursosCache = body.data;
    renderCursos(cursosCache, body.consultadoEn);
  } catch {
    setBanner(listAlert, 'Error de conexión al consultar los cursos.');
  } finally {
    listEl.setAttribute('aria-busy', 'false');
    if (reloadBtn) reloadBtn.disabled = false;
  }
};

const handleToggleActivo = async (curso, btn) => {
  setBanner(listAlert, '');
  setBanner(listStatus, '');
  const nextActivo = !curso.activo;
  btn.disabled = true;
  btn.textContent = nextActivo ? 'Activando...' : 'Pausando...';

  try {
    const res = await fetch(`/api/admin/cursos/${encodeURIComponent(curso.id)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activo: nextActivo }),
    });
    if (handleUnauthorized(res)) return;
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      setBanner(listAlert, body?.error?.message || 'No se pudo actualizar el estado del curso.');
      btn.disabled = false;
      btn.textContent = curso.activo ? 'Pausar' : 'Activar';
      return;
    }
    setBanner(listStatus, `Curso "${curso.nombre}" ${nextActivo ? 'activado' : 'pausado'}.`);
    await fetchCursos();
  } catch {
    setBanner(listAlert, 'Error de conexión al actualizar el estado del curso.');
    btn.disabled = false;
    btn.textContent = curso.activo ? 'Pausar' : 'Activar';
  }
};

const openDeleteDialog = (curso) => {
  if (!deleteDialog || !deleteMessage) return;
  pendingDelete = curso;
  deleteMessage.textContent = `¿Querés eliminar "${curso.nombre}"? Esta acción no se puede deshacer.`;
  deleteDialog.returnValue = '';
  deleteDialog.showModal();
};

const executeDelete = async (curso) => {
  setBanner(listAlert, '');
  setBanner(listStatus, '');

  try {
    const res = await fetch(`/api/admin/cursos/${encodeURIComponent(curso.id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (handleUnauthorized(res)) return;
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      setBanner(listAlert, body?.error?.message || 'No se pudo eliminar el curso.');
      return;
    }
    if (editingId === curso.id) resetFormToCreate();
    setBanner(listStatus, `Curso "${curso.nombre}" eliminado.`);
    await fetchCursos();
  } catch {
    setBanner(listAlert, 'Error de conexión al eliminar el curso.');
  }
};

deleteDialog?.addEventListener('close', () => {
  const decision = deleteDialog.returnValue;
  deleteDialog.returnValue = '';
  const target = pendingDelete;
  pendingDelete = null;
  if (decision === 'confirm' && target) {
    executeDelete(target);
  }
});

for (const [key, entry] of Object.entries(fields)) {
  if (key === 'dias') {
    for (const cb of diaCheckboxes) cb.addEventListener('change', () => setFieldError('dias', ''));
  } else {
    entry.input?.addEventListener('input', () => setFieldError(key, ''));
    entry.input?.addEventListener('change', () => setFieldError(key, ''));
  }
}

cancelEditBtn?.addEventListener('click', () => {
  resetFormToCreate();
  setBanner(formStatus, '');
});

resetBtn?.addEventListener('click', () => {
  resetFormToCreate();
  setBanner(formStatus, '');
});

reloadBtn?.addEventListener('click', () => {
  setBanner(listStatus, '');
  fetchCursos();
});

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  setBanner(formAlert, '');
  setBanner(formStatus, '');

  const payload = readAndValidatePayload();
  if (!payload || !submitBtn) return;

  const isEdit = Boolean(editingId);
  const url = isEdit ? `/api/admin/cursos/${encodeURIComponent(editingId)}` : '/api/admin/cursos';
  const method = isEdit ? 'PATCH' : 'POST';

  submitBtn.disabled = true;
  submitBtn.textContent = isEdit ? 'Guardando...' : 'Creando...';

  try {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (handleUnauthorized(res)) return;

    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const serverFields = body?.error?.fields;
      let firstInvalid = null;
      if (serverFields && typeof serverFields === 'object') {
        for (const [key, msg] of Object.entries(serverFields)) {
          if (typeof msg === 'string' && fields[key]) {
            setFieldError(key, msg);
            firstInvalid ??= fields[key].input;
          }
        }
      }
      if (firstInvalid) firstInvalid.focus();
      setBanner(formAlert, body?.error?.message || 'No se pudo guardar el curso.');
      return;
    }

    const nombreGuardado = body?.data?.nombre || payload.nombre;
    resetFormToCreate();
    setBanner(formStatus, isEdit ? `Curso "${nombreGuardado}" actualizado.` : `Curso "${nombreGuardado}" creado.`);
    await fetchCursos();
  } catch {
    setBanner(formAlert, 'Error de conexión al guardar el curso.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = editingId ? 'Guardar cambios' : 'Crear curso';
  }
});

fetchCursos();
