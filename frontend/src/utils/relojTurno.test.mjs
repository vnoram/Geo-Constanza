import { test } from "node:test";
import assert from "node:assert/strict";
import { minutosAnticipo, progresoHora, arcoAstrolabio, puntoAstrolabio, arcoReloj, estadoRelojTurno, intervaloRelojTurno, puntoReloj } from "./relojTurno.js";

import { geocercaDelMarcaje } from "./geocercaMarcaje.js";

const turno = (fecha = "2026-11-30", hora_inicio = "19:00", hora_fin = "07:00") => ({ fecha, hora_inicio, hora_fin });
const noche = intervaloRelojTurno(turno());

test("turno nocturno con fecha de Prisma termina al día siguiente en Chile", () => {
  const iso = intervaloRelojTurno({ ...turno(), fecha: "2026-11-30T00:00:00.000Z" });
  assert.equal(iso.inicio, Date.parse("2026-11-30T22:00:00Z"));
  assert.equal(iso.fin, Date.parse("2026-12-01T10:00:00Z"));
  assert.equal(iso.finMin, 1860);
});

test("antes de empezar no se dibuja progreso ni exceso", () => {
  const estado = estadoRelojTurno(noche, new Date("2026-11-30T21:45:00Z"));
  assert.equal(estado.fase, "antes");
  assert.equal(estado.valor, "15 min");
  assert.equal(estado.avanceMin, noche.inicioMin);
  assert.equal(estado.excesoMin, 0);
});

test("medianoche: muestra 01:00, seis horas restantes y progreso continuo", () => {
  const estado = estadoRelojTurno(noche, new Date("2026-12-01T04:00:00Z"));
  assert.equal(estado.hora, "01:00");
  assert.equal(estado.valor, "6 h");
  assert.equal(estado.avanceMin, 1500);
});

test("fin exacto y exceso se distinguen sin cerrar la asistencia", () => {
  assert.equal(estadoRelojTurno(noche, new Date(noche.fin)).fase, "fin");
  const estado = estadoRelojTurno(noche, new Date(noche.fin + 30 * 60000));
  assert.equal(estado.hora, "07:30");
  assert.equal(estado.valor, "30 min");
  assert.equal(estado.excesoMin, 30);
  assert.equal(estado.avanceMin, noche.finMin);
  assert.equal(estado.excedido, true);
});

test("un turno con salida registrada no acumula avisos de exceso", () => {
  const estado = estadoRelojTurno(noche, new Date(noche.fin + 3600000), true);
  assert.equal(estado.fase, "finalizado");
  assert.equal(estado.valor, null);
  assert.equal(estado.excedido, false);
  assert.equal(estado.excesoMin, 0);
});

test("horario diurno y otro horario nocturno no dependen del 19–07", () => {
  const dia = intervaloRelojTurno(turno("2026-11-30", "08:00", "20:00"));
  assert.equal(dia.finMin, 1200);
  assert.equal(estadoRelojTurno(dia, new Date("2026-11-30T15:00:00Z")).valor, "8 h");
  const otro = intervaloRelojTurno(turno("2026-11-30", "20:00", "08:00"));
  assert.equal(otro.finMin, 1920);
});

test("los cambios de hora de Chile producen noches reales de 11 y 13 h", () => {
  const primavera = intervaloRelojTurno(turno("2026-09-05"));
  const otono = intervaloRelojTurno(turno("2026-04-04"));
  assert.equal((primavera.fin - primavera.inicio) / 3600000, 11);
  assert.equal((otono.fin - otono.inicio) / 3600000, 13);
  assert.equal(estadoRelojTurno(primavera, new Date(primavera.inicio)).valor, "11 h");
  assert.equal(estadoRelojTurno(otono, new Date(otono.inicio)).valor, "13 h");
});

test("datos ausentes o inválidos no generan NaN ni una esfera engañosa", () => {
  for (const dato of [null, {}, turno("2026-02-30"), turno("2026-11-30", "24:00"), turno("2026-11-30", "07:00", "07:00")]) {
    assert.equal(intervaloRelojTurno(dato), null);
  }
  assert.equal(estadoRelojTurno(null, new Date()), null);
  assert.equal(estadoRelojTurno(noche, new Date("inválida")), null);
});

test("geometría: 00 arriba, 06 derecha, 12 abajo, 18 izquierda", () => {
  for (const [m, x, y] of [[0, 160, 44], [360, 276, 160], [720, 160, 276], [1080, 44, 160]]) {
    const p = puntoReloj(m, 116);
    assert.ok(Math.abs(p.x - x) < 1e-8);
    assert.ok(Math.abs(p.y - y) < 1e-8);
  }
  assert.equal(arcoReloj(1140, 1140), "");
  assert.match(arcoReloj(1140, 1860), / 0 0 1 /);
  assert.match(arcoReloj(420, 450), / 0 0 1 /);
});

test("astrolabio: inicio izquierda, mitad arriba y fin derecha, sin saltos", () => {
  for (const [p, x, y] of [[0, 29, 160], [0.5, 160, 29], [1, 291, 160]]) {
    const punto = puntoAstrolabio(p);
    assert.ok(Math.abs(punto.x - x) < 1e-8);
    assert.ok(Math.abs(punto.y - y) < 1e-8);
  }
  const mitad = estadoRelojTurno(noche, new Date("2026-12-01T04:00:00Z"));
  assert.equal(mitad.progreso, 0.5);
  assert.equal(mitad.progresoExceso, 0);
  const exceso = estadoRelojTurno(noche, new Date(noche.fin + 30 * 60000));
  assert.equal(exceso.progreso, 1);
  const punto = puntoAstrolabio(exceso.progreso + exceso.progresoExceso);
  assert.ok(punto.x < 291 && punto.x > 160 && punto.y > 160);
  assert.equal(arcoAstrolabio(0, 0), "");
  assert.match(arcoAstrolabio(0, 1), / 0 0 1 /);
});

test("el progreso no retrocede cuando Chile repite una hora", () => {
  const intervalo = intervaloRelojTurno(turno("2026-04-04"));
  const antes = estadoRelojTurno(intervalo, new Date("2026-04-05T02:30:00Z"));
  const despues = estadoRelojTurno(intervalo, new Date("2026-04-05T03:30:00Z"));
  assert.equal(antes.hora, despues.hora);
  assert.ok(despues.progreso > antes.progreso);
});

test("la geocerca solo dice En zona cuando lo verifica el servidor", () => {
  assert.equal(geocercaDelMarcaje(null).estado, "Sin verificar");
  assert.equal(geocercaDelMarcaje({ verificacion: "verificado" }).estado, "Sin verificar");
  const m = { hora_entrada: "19:00" };
  assert.equal(geocercaDelMarcaje({ ...m, verificacion: "verificado" }).estado, "En zona");
  assert.equal(geocercaDelMarcaje({ ...m, verificacion: "tablet" }).estado, "Equipo fijo");
  assert.equal(geocercaDelMarcaje({ ...m, verificacion: "por_revisar" }).estado, "Por revisar");
  assert.equal(geocercaDelMarcaje({ ...m, verificacion: "sin_ubicacion" }).detalle, "Sin ubicación");
  assert.equal(geocercaDelMarcaje({ ...m, verificacion: "por_revisar", revision: "aprobado" }).estado, "Autorizado");
  assert.equal(geocercaDelMarcaje({ ...m, verificacion: "verificado", revision: "rechazado" }).estado, "No validada");
  assert.equal(geocercaDelMarcaje(m).estado, "Sin información");
});

test("progresoHora ubica la hora de marca dentro del turno, incluso pasada la medianoche", () => {
  assert.equal(progresoHora(noche, "19:00"), 0);
  assert.equal(progresoHora(noche, "18:50"), 0);
  assert.equal(progresoHora(noche, "19:30"), 0.5 / 12);
  assert.equal(progresoHora(noche, "01:00"), 0.5);
  assert.equal(progresoHora(noche, "07:00"), 1);
  assert.equal(progresoHora(noche, "x"), null);
  assert.equal(progresoHora(null, "19:00"), null);
});

test("minutosAnticipo mide cuánto antes del inicio se marcó (0 si no fue antes)", () => {
  const i = intervaloRelojTurno({ fecha: "2026-11-30", hora_inicio: "07:00", hora_fin: "19:00" });
  assert.equal(minutosAnticipo(i, "06:45"), 15);
  assert.equal(minutosAnticipo(i, "07:05"), 0);
  assert.equal(minutosAnticipo(i, null), 0);
});
