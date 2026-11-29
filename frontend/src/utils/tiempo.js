/** Texto relativo breve: «ahora», «hace 14 min», «hace 3 h», «ayer», «hace 8 días». */
export function hace(iso, vacio = "sin registro") {
  if (!iso) return vacio;
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  if (min < 1440) return `hace ${Math.round(min / 60)} h`;
  const dias = Math.round(min / 1440);
  return dias === 1 ? "ayer" : `hace ${dias} días`;
}

/** Fecha y hora exactas en hora local, para el tooltip de un tiempo relativo. */
export const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }) : "—");

/** Minúsculas sin tildes, para búsquedas tolerantes. */
export const normalizar = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Además quita puntos y espacios: sirve para buscar RUT con o sin puntos. */
export const normalizarRut = (t) => normalizar(t).replace(/[.\s]/g, "");
