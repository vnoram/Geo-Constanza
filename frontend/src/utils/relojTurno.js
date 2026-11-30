import { ahoraChile, sumarDias } from "./fechaChile.js";

const MINUTO = 60000;
const HORA_VALIDA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Hora civil chilena, sin depender del huso del navegador. Coincide con el servidor
 * en horas repetidas (primera ocurrencia) e inexistentes (desplazar hacia delante). */
function instanteChile(fecha, hora) {
  const pared = Date.parse(`${fecha}T${hora}:00Z`);
  const offsets = new Set([-36, 0, 36].map(horas => {
    const muestra = new Date(pared + horas * 3600000);
    const local = ahoraChile(muestra);
    return Date.parse(`${local.fecha}T${local.hora}:00Z`) - muestra.getTime();
  }));
  const candidatos = [...offsets].map(offset => pared - offset);
  const exactos = candidatos.filter(instante => {
    const local = ahoraChile(new Date(instante));
    return local.fecha === fecha && local.hora === hora;
  });
  return exactos.length ? Math.min(...exactos) : Math.max(...candidatos);
}

export function minutosHora(hora) {
  if (!HORA_VALIDA.test(hora ?? "")) return null;
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
}

/** Solo presentación: no decide la vigencia ni los permisos de marcación. */
export function intervaloRelojTurno(turno) {
  const fecha = turno?.fecha instanceof Date
    ? (Number.isFinite(+turno.fecha) ? turno.fecha.toISOString().slice(0, 10) : "")
    : String(turno?.fecha ?? "").slice(0, 10);
  const inicioMin = minutosHora(turno?.hora_inicio);
  const finMin = minutosHora(turno?.hora_fin);
  const dia = Date.parse(`${fecha}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !Number.isFinite(dia)
    || new Date(dia).toISOString().slice(0, 10) !== fecha
    || inicioMin === null || finMin === null || inicioMin === finMin) return null;
  const nocturno = finMin < inicioMin;
  return {
    inicio: instanteChile(fecha, turno.hora_inicio),
    fin: instanteChile(nocturno ? sumarDias(fecha, 1) : fecha, turno.hora_fin),
    inicioMin,
    finMin: finMin + (nocturno ? 1440 : 0),
  };
}

function duracion(minutos) {
  const h = Math.floor(minutos / 60), m = minutos % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

export function estadoRelojTurno(intervalo, ahora, finalizado = false) {
  const instante = +ahora;
  if (!intervalo || !Number.isFinite(instante)) return null;
  const hora = ahoraChile(new Date(instante)).hora;
  const { inicio, fin, inicioMin, finMin } = intervalo;
  const terminado = instante >= fin;
  const excedido = !finalizado && instante > fin;
  const fase = finalizado ? "finalizado" : instante < inicio ? "antes" : excedido ? "excedido" : terminado ? "fin" : "en-horario";
  const etiqueta = { finalizado: "Turno finalizado", antes: "Comienza en", excedido: "Exceso de horario", fin: "Fin del horario", "en-horario": "Tiempo restante" }[fase];
  const valor = fase === "antes" ? duracion(Math.ceil((inicio - instante) / MINUTO))
    : fase === "en-horario" ? duracion(Math.ceil((fin - instante) / MINUTO))
      : fase === "excedido" ? duracion(Math.floor((instante - fin) / MINUTO)) : null;
  // La esfera representa horas civiles de 24 h. Los contadores usan tiempo real
  // para que una noche de cambio de hora dure 11/13 h, no siempre 12.
  const actualMin = minutosHora(hora);
  const avanceMin = instante <= inicio ? inicioMin : terminado ? finMin
    : (actualMin < inicioMin ? actualMin + 1440 : actualMin);
  const excesoMin = excedido ? Math.min((instante - fin) / MINUTO, 1439) : 0;
  const progreso = Math.max(0, Math.min(1, (instante - inicio) / (fin - inicio)));
  // El servidor cierra el turno solo 2 h después del término; el exceso nunca pasa de ahí.
  const progresoExceso = excedido ? Math.min(Math.min(instante - fin, 120 * MINUTO) / (fin - inicio), 0.999) : 0;
  return { hora, fase, etiqueta, valor, avanceMin, excesoMin, excedido, progreso, progresoExceso };
}

export function puntoReloj(minuto, radio) {
  const angulo = minuto / 1440 * Math.PI * 2 - Math.PI / 2;
  return { x: 160 + radio * Math.cos(angulo), y: 160 + radio * Math.sin(angulo) };
}

export function arcoReloj(desde, hasta, radio = 116) {
  if (hasta <= desde) return "";
  const a = puntoReloj(desde, radio), b = puntoReloj(hasta, radio);
  return `M${a.x} ${a.y} A${radio} ${radio} 0 ${hasta - desde > 720 ? 1 : 0} 1 ${b.x} ${b.y}`;
}

/** Inicio a la izquierda, mitad arriba y fin a la derecha, siempre horario.
 * La mitad inferior se reserva para el exceso, sin reiniciar el indicador. */
export function puntoAstrolabio(progreso, radio = 131) {
  return puntoReloj(1080 + 720 * progreso, radio);
}

export function arcoAstrolabio(desde, hasta, radio = 131) {
  return arcoReloj(1080 + 720 * desde, 1080 + 720 * hasta, radio);
}

/** Posición (0 = inicio del turno, 1 = fin) de una hora "HH:MM" del mismo turno.
 * Una entrada anticipada queda en 0; si pasa de medianoche cuenta como del día siguiente. */
/** Minutos que la hora marcada se adelantó al inicio del turno (0 si no fue antes). */
export function minutosAnticipo(intervalo, hora) {
  const min = minutosHora(hora);
  if (!intervalo || min === null) return 0;
  let m = min;
  if (m < intervalo.inicioMin - 120) m += 1440;
  return Math.max(0, Math.min(120, intervalo.inicioMin - m));
}

export function progresoHora(intervalo, hora) {
  const min = minutosHora(hora);
  if (!intervalo || min === null) return null;
  const { inicioMin, finMin } = intervalo;
  const total = finMin - inicioMin;
  let m = min;
  if (m < inicioMin - 120) m += 1440;
  return Math.max(0, Math.min(1.5, (m - inicioMin) / total));
}
