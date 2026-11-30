import { T } from "../../theme/theme";
import { Icon } from "./Icon";
import { Selector } from "./Selector";

/**
 * Buscador y filtros por estado de una lista, con contador en cada filtro.
 * ESTÁNDAR de la app: el buscador ocupa el ancho y los filtros van en UN solo botón de icono
 * (sliders) con menú desplegable; el botón se resalta cuando hay un filtro distinto del primero.
 *  - filtros: [{ id, etiqueta, n?, alerta? }]; `n` (contador) es opcional; `alerta` pinta el filtro en ámbar cuando n > 0.
 * El filtrado en sí lo hace la pantalla: este componente solo muestra y avisa los cambios.
 */
export function BarraFiltros({ busqueda, onBusqueda, placeholder = "Buscar…", filtros, filtro, onFiltro, etiquetaGrupo = "Filtrar por estado" }) {
  return (
    <div className="gc-barra">
      <label className="gc-buscar">
        <Icon name="search" size={15} color={T.textMut} />
        <input type="search" value={busqueda} onChange={(ev) => onBusqueda(ev.target.value)} placeholder={placeholder} aria-label={placeholder.replace(/…$/, "")} />
      </label>
      <Selector icono="sliders-vertical" resaltado={filtro !== filtros[0]?.id} etiqueta={etiquetaGrupo}
        value={filtro} onChange={onFiltro}
        opciones={filtros.map((f) => ({ valor: f.id, etiqueta: `${f.alerta && f.n > 0 ? "⚠ " : ""}${f.etiqueta}${f.n == null ? "" : ` · ${f.n}`}` }))} />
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
