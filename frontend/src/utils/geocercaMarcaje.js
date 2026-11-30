/** Etiqueta de presentación basada en la verificación devuelta por el servidor.
 * La precisión local por sí sola nunca demuestra estar dentro de la geocerca. */
export function geocercaDelMarcaje(marcaje) {
  if (!marcaje?.hora_entrada) return { estado: "Sin verificar", detalle: "Se verifica al marcar", color: "textSec" };
  if (marcaje.revision === "rechazado") return { estado: "No validada", detalle: "Marcaje rechazado por el supervisor", color: "alert" };
  if (marcaje.verificacion === "verificado") return { estado: "En zona", detalle: "Ubicación verificada", color: "accent" };
  if (marcaje.verificacion === "tablet") return { estado: "Equipo fijo", detalle: "Marcaje desde la tablet", color: "accent" };
  if (marcaje.revision === "aprobado") return { estado: "Autorizado", detalle: "Marcaje aprobado por el supervisor", color: "accent" };
  if (["por_revisar", "sin_ubicacion"].includes(marcaje.verificacion)) return {
    estado: "Por revisar", detalle: marcaje.verificacion === "sin_ubicacion" ? "Sin ubicación" : "Fuera de rango o ubicación imprecisa", color: "yellow",
  };
  return { estado: "Sin información", detalle: "Sin verificación de ubicación", color: "textSec" };
}
