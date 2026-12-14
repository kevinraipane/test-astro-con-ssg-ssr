export const DIAS_SEMANA_VALIDOS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

export type DiaValido = (typeof DIAS_SEMANA_VALIDOS)[number];

/** Proyección explícita de columnas SQL (prohibido usar '*'). */
export const CURSO_PUBLICO_COLUMNS =
  'id, nombre, descripcion, dias, hora_inicio, hora_fin, precio, cupo_maximo' as const;

export const CURSO_ADMIN_COLUMNS =
  'id, nombre, descripcion, dias, hora_inicio, hora_fin, precio, cupo_maximo, activo, actualizado_en' as const;

/** Fila interna proyectada para lectura pública (no sale de src/api/). */
export interface CursoPublicoRow {
  id: string;
  nombre: string;
  descripcion: string;
  dias: DiaValido[];
  hora_inicio: string;
  hora_fin: string;
  precio: number;
  cupo_maximo: number;
}

/** Fila interna proyectada para lectura/escritura administrativa (no sale de src/api/). */
export interface CursoAdminRow extends CursoPublicoRow {
  activo: boolean;
  actualizado_en: string;
}

/** DTO de salida público (landing / y GET /api/cursos*). */
export interface CursoPublicoDTO {
  id: string;
  nombre: string;
  descripcion: string;
  dias: DiaValido[];
  diasTexto: string;
  horaInicio: string;
  horaFin: string;
  horarioTexto: string;
  duracionMinutos: number;
  precio: number;
  cupoMaximo: number;
}

/** DTO de salida administrativo (/admin y /api/admin/cursos*). */
export interface CursoAdminDTO extends CursoPublicoDTO {
  activo: boolean;
  actualizadoEn: string;
}

/** DTO de entrada validado para crear un curso (POST /api/admin/cursos). */
export interface CrearCursoDTO {
  nombre: string;
  descripcion: string;
  dias: DiaValido[];
  horaInicio: string;
  horaFin: string;
  precio: number;
  cupoMaximo: number;
  activo: boolean;
}

/** DTO de entrada validado para actualización parcial (PATCH /api/admin/cursos/:id). */
export type ActualizarCursoDTO = Partial<CrearCursoDTO>;

/** Payload tipado de inserción en Supabase (generado solo por mappers de entrada). */
export interface CursoInsertRow {
  nombre: string;
  descripcion: string;
  dias: DiaValido[];
  hora_inicio: string;
  hora_fin: string;
  precio: number;
  cupo_maximo: number;
  activo: boolean;
}

export type CursoUpdateRow = Partial<CursoInsertRow>;

function formatHoraSinSegundos(hora: string): string {
  const [hh = '00', mm = '00'] = hora.split(':');
  return `${hh.padStart(2, '0')}:${mm.padStart(2, '0')}`;
}

function toMinutosDesdeMedianoche(horaHHMM: string): number {
  const [hh = '0', mm = '0'] = horaHHMM.split(':');
  return Number(hh) * 60 + Number(mm);
}

function formatDiasTexto(dias: readonly DiaValido[]): string {
  if (dias.length === 0) return '';
  if (dias.length === 1) return dias[0];
  if (dias.length === 2) return `${dias[0]} y ${dias[1]}`;
  return `${dias.slice(0, -1).join(', ')} y ${dias[dias.length - 1]}`;
}

/** Transforma una fila pública de PostgreSQL al DTO público de salida. */
export function mapRowToCursoPublicoDTO(row: CursoPublicoRow): CursoPublicoDTO {
  const horaInicio = formatHoraSinSegundos(row.hora_inicio);
  const horaFin = formatHoraSinSegundos(row.hora_fin);
  const dias = [...row.dias];

  return {
    id: row.id,
    nombre: row.nombre,
    descripcion: row.descripcion,
    dias,
    diasTexto: formatDiasTexto(dias),
    horaInicio,
    horaFin,
    horarioTexto: `${horaInicio} a ${horaFin} hs`,
    duracionMinutos: toMinutosDesdeMedianoche(horaFin) - toMinutosDesdeMedianoche(horaInicio),
    precio: row.precio,
    cupoMaximo: row.cupo_maximo,
  };
}

/** Transforma una fila administrativa de PostgreSQL al DTO admin de salida. */
export function mapRowToCursoAdminDTO(row: CursoAdminRow): CursoAdminDTO {
  return {
    ...mapRowToCursoPublicoDTO(row),
    activo: row.activo,
    actualizadoEn: row.actualizado_en,
  };
}

/** Traduce un CrearCursoDTO validado a columnas explícitas de inserción (anti-Mass Assignment). */
export function mapCrearCursoDtoToInsert(dto: CrearCursoDTO): CursoInsertRow {
  return {
    nombre: dto.nombre,
    descripcion: dto.descripcion,
    dias: [...dto.dias],
    hora_inicio: dto.horaInicio,
    hora_fin: dto.horaFin,
    precio: dto.precio,
    cupo_maximo: dto.cupoMaximo,
    activo: dto.activo,
  };
}

/** Traduce un ActualizarCursoDTO validado a columnas explícitas de actualización parcial. */
export function mapActualizarCursoDtoToUpdate(dto: ActualizarCursoDTO): CursoUpdateRow {
  const update: CursoUpdateRow = {};

  if (dto.nombre !== undefined) update.nombre = dto.nombre;
  if (dto.descripcion !== undefined) update.descripcion = dto.descripcion;
  if (dto.dias !== undefined) update.dias = [...dto.dias];
  if (dto.horaInicio !== undefined) update.hora_inicio = dto.horaInicio;
  if (dto.horaFin !== undefined) update.hora_fin = dto.horaFin;
  if (dto.precio !== undefined) update.precio = dto.precio;
  if (dto.cupoMaximo !== undefined) update.cupo_maximo = dto.cupoMaximo;
  if (dto.activo !== undefined) update.activo = dto.activo;

  return update;
}
