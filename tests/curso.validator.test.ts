import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiError } from '../src/api/errors/apiError.ts';
import {
  validarActualizarCursoPayload,
  validarCoherenciaHorario,
  validarCrearCursoPayload,
  validarUuidCurso,
} from '../src/api/validators/curso.validator.ts';

const CURSO_VALIDO = {
  nombre: '  Torno Alfarero  ',
  descripcion: '  Práctica en torno eléctrico.  ',
  dias: ['Martes', 'Miércoles'],
  horaInicio: '18:00',
  horaFin: '20:00',
  precio: 52000,
  cupoMaximo: 12,
  activo: true,
};

function assertValidationError(fn: () => unknown, expectedField?: string): void {
  assert.throws(
    fn,
    (err: unknown) => {
      assert.ok(err instanceof ApiError);
      assert.equal(err.status, 400);
      assert.equal(err.code, 'VALIDATION_ERROR');
      if (expectedField) {
        assert.ok(err.fields && expectedField in err.fields, `Falta field "${expectedField}"`);
      }
      return true;
    },
  );
}

describe('validarUuidCurso', () => {
  it('acepta UUID válido y normaliza espacios/minúsculas', () => {
    const id = validarUuidCurso(' 550E8400-E29B-41D4-A716-446655440000 ');
    assert.equal(id, '550e8400-e29b-41d4-a716-446655440000');
  });

  it('rechaza UUID inválido o intento de inyección PostgREST', () => {
    for (const bad of ['', '123', 'id.eq.1,activo.eq.false', null, 42]) {
      assertValidationError(() => validarUuidCurso(bad), 'id');
    }
  });
});

describe('validarCrearCursoPayload', () => {
  it('normaliza payload completo y aplica defaults en payload mínimo', () => {
    const completo = validarCrearCursoPayload(CURSO_VALIDO);
    assert.deepEqual(completo, {
      nombre: 'Torno Alfarero',
      descripcion: 'Práctica en torno eléctrico.',
      dias: ['Martes', 'Miércoles'],
      horaInicio: '18:00',
      horaFin: '20:00',
      precio: 52000,
      cupoMaximo: 12,
      activo: true,
    });

    const minimo = validarCrearCursoPayload({
      nombre: 'Cerámica Inicial',
      dias: ['Lunes'],
      horaInicio: '08:00',
      horaFin: '09:00',
      precio: 5000,
    });
    assert.equal(minimo.descripcion, '');
    assert.equal(minimo.cupoMaximo, 10);
    assert.equal(minimo.activo, true);
  });

  it('rechaza Mass Assignment, Prototype Pollution y payloads no objeto', () => {
    for (const bad of [null, [], 'texto', 123]) {
      assertValidationError(() => validarCrearCursoPayload(bad), 'payload');
    }
    assertValidationError(() => validarCrearCursoPayload({ ...CURSO_VALIDO, id: 'x' }), 'id');
    assertValidationError(() => validarCrearCursoPayload({ ...CURSO_VALIDO, rol: 'admin' }), 'rol');
    assertValidationError(
      () => validarCrearCursoPayload(JSON.parse('{"nombre":"Torno","dias":["Lunes"],"horaInicio":"10:00","horaFin":"12:00","precio":10000,"__proto__":{}}')),
      'payload',
    );
    assertValidationError(() => validarCrearCursoPayload({ ...CURSO_VALIDO, constructor: {} }), 'payload');
    assertValidationError(() => validarCrearCursoPayload({ ...CURSO_VALIDO, prototype: {} }), 'payload');
  });

  it('rechaza reglas de negocio inválidas por campo', () => {
    const casos: Array<[string, Record<string, unknown>, string]> = [
      ['nombre corto', { ...CURSO_VALIDO, nombre: 'AB' }, 'nombre'],
      ['nombre largo', { ...CURSO_VALIDO, nombre: 'A'.repeat(81) }, 'nombre'],
      ['nombre con control', { ...CURSO_VALIDO, nombre: 'Curso\u0000' }, 'nombre'],
      ['descripcion larga', { ...CURSO_VALIDO, descripcion: 'A'.repeat(301) }, 'descripcion'],
      ['descripcion con control', { ...CURSO_VALIDO, descripcion: 'Linea\n' }, 'descripcion'],
      ['dias vacío', { ...CURSO_VALIDO, dias: [] }, 'dias'],
      ['dias domingo', { ...CURSO_VALIDO, dias: ['Domingo'] }, 'dias'],
      ['dias duplicados', { ...CURSO_VALIDO, dias: ['Martes', 'Martes'] }, 'dias'],
      ['dias con null', { ...CURSO_VALIDO, dias: [null] }, 'dias'],
      ['horaInicio con segundos', { ...CURSO_VALIDO, horaInicio: '10:00:00' }, 'horaInicio'],
      ['horaInicio muy temprana', { ...CURSO_VALIDO, horaInicio: '07:30', horaFin: '09:30' }, 'horaInicio'],
      ['horaInicio > 21:00', { ...CURSO_VALIDO, horaInicio: '21:15', horaFin: '22:00' }, 'horaInicio'],
      ['horaFin > 22:00', { ...CURSO_VALIDO, horaFin: '22:30' }, 'horaFin'],
      ['horaFin <= horaInicio', { ...CURSO_VALIDO, horaInicio: '18:00', horaFin: '17:00' }, 'horaFin'],
      ['duración < 60 min', { ...CURSO_VALIDO, horaInicio: '10:00', horaFin: '10:45' }, 'horaFin'],
      ['duración > 240 min', { ...CURSO_VALIDO, horaInicio: '09:00', horaFin: '14:00' }, 'horaFin'],
      ['precio bajo', { ...CURSO_VALIDO, precio: 4999 }, 'precio'],
      ['precio decimal', { ...CURSO_VALIDO, precio: 45000.5 }, 'precio'],
      ['precio alto', { ...CURSO_VALIDO, precio: 500001 }, 'precio'],
      ['cupo 0', { ...CURSO_VALIDO, cupoMaximo: 0 }, 'cupoMaximo'],
      ['cupo > 30', { ...CURSO_VALIDO, cupoMaximo: 31 }, 'cupoMaximo'],
      ['activo string', { ...CURSO_VALIDO, activo: 'si' }, 'activo'],
    ];

    for (const [label, payload, field] of casos) {
      assert.doesNotThrow(() => {
        assertValidationError(() => validarCrearCursoPayload(payload), field);
      }, `Falló caso: ${label}`);
    }
  });
});

describe('validarActualizarCursoPayload y validarCoherenciaHorario', () => {
  it('acepta actualización parcial válida', () => {
    assert.deepEqual(validarActualizarCursoPayload({ precio: 48000, activo: false }), {
      precio: 48000,
      activo: false,
    });
    assert.deepEqual(validarActualizarCursoPayload({ horaInicio: '19:00' }), { horaInicio: '19:00' });
  });

  it('rechaza body vacío, claves extra, null y horarios incoherentes', () => {
    assertValidationError(() => validarActualizarCursoPayload({}), 'payload');
    assertValidationError(() => validarActualizarCursoPayload({ actualizado_en: '2026-01-01' }), 'actualizado_en');
    assertValidationError(() => validarActualizarCursoPayload({ precio: null }), 'precio');
    assertValidationError(
      () => validarActualizarCursoPayload({ horaInicio: '18:00', horaFin: '18:30' }),
      'horaFin',
    );
  });

  it('validarCoherenciaHorario detecta incompatibilidad con hora existente', () => {
    assert.equal(validarCoherenciaHorario('10:00', '12:00'), null);
    assert.ok(validarCoherenciaHorario('10:00', '10:30'));
    assert.ok(validarCoherenciaHorario('09:00', '14:00'));
    assert.ok(validarCoherenciaHorario('18:00', '17:00'));
  });
});
