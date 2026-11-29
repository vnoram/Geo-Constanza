import { T } from "../../theme/theme";
import { Icon } from "./Icon";

/**
 * Buscador y filtros por estado de una lista, con contador en cada filtro.
 *  - filtros: [{ id, etiqueta, n, alerta? }]; `alerta` pinta el filtro en ámbar cuando n > 0.
 * El filtrado en sí lo hace la pantalla: este componente solo muestra y avisa los cambios.
 */
export function BarraFiltros({ busqueda, onBusqueda, placeholder = "Buscar…", filtros, filtro, onFiltro, etiquetaGrupo = "Filtrar por estado" }) {
  return (
    <div className="gc-barra">
      <label className="gc-buscar">
        <Icon name="search" size={15} color={T.textMut} />
        <input type="search" value={busqueda} onChange={(ev) => onBusqueda(ev.target.value)} placeholder={placeholder} aria-label={placeholder.replace(/…$/, "")} />
      </label>
      <div className="gc-filtros" role="group" aria-label={etiquetaGrupo}>
        {filtros.map((f) => (
          <button key={f.id} type="button" aria-pressed={filtro === f.id}
            className={`gc-filtro${filtro === f.id ? " gc-filtro--on" : ""}${f.alerta && f.n ? " gc-filtro--alerta" : ""}`}
            onClick={() => onFiltro(f.id)}>
            {f.alerta && f.n > 0 && <Icon name="triangle-alert" size={13} />}{f.etiqueta} · {f.n}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Mensaje de lista vacía por búsqueda/filtro, con botón para limpiarlos. */
export function SinCoincidencias({ hayFiltros, onLimpiar, children = "Ninguna coincide con la búsqueda o el filtro." }) {
  return (
    <div className="gc-empty" role="status" style={{ color: T.textMut, fontSize: 13, padding: 24, textAlign: "center" }}>
      {children}
      {hayFiltros && <div style={{ marginTop: 10 }}><button type="button" className="gc-filtro" onClick={onLimpiar}>Limpiar filtros</button></div>}
    </div>
  );
}
