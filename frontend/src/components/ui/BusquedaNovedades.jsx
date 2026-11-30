import { useMemo, useState } from "react";
import { T } from "../../theme/theme";
import { Icon } from "./Icon";
import { esAutomatica, esRutina, horaNovedad } from "../../utils/novedades";
import "./BusquedaNovedades.css";

const URGENCIA = { rojo: "#E5252A", amarillo: "#F0A35E", verde: "#3E9A72" };
const FECHA = new Intl.DateTimeFormat("es-CL", { weekday: "short", day: "numeric", month: "short", timeZone: "America/Santiago" });
const sinTildes = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const fechaCorta = (iso) => FECHA.format(new Date(iso)).replace(/\./g, "").replace(",", "");

const FILTROS_VACIOS = { categoria: "", instalacion: "", urgencia: "", guardia: "", resolvio: "" };
const TODOS_LOS_FILTROS = ["categoria", "instalacion", "urgencia", "guardia"];
const CATEGORIAS = { incidencias: "Incidencias resueltas", rutina: "Rondas y registros" };

function Resaltado({ texto, consulta }) {
  const t = String(texto ?? "");
  const q = sinTildes(consulta).trim();
  if (!q) return t;
  const i = sinTildes(t).indexOf(q);
  if (i < 0) return t;
  return <>{t.slice(0, i)}<mark>{t.slice(i, i + q.length)}</mark>{t.slice(i + q.length)}</>;
}

const DIA_LARGO = new Intl.DateTimeFormat("es-CL", { weekday: "long", day: "numeric", month: "short", timeZone: "America/Santiago" });
const claveDia = (iso) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santiago" }).format(new Date(iso));

/**
 * Tabla de novedades. Con `agrupada` no repite la fecha en cada fila: las separa por día (más reciente arriba).
 */
export function TablaNovedades({ filas, onAbrir, mostrarGuardia = true, consulta = "", agrupada = false }) {
  const hoy = claveDia(new Date().toISOString());
  const fila = (n) => {
    const urg = n.urgencia ?? "verde";
    const rutina = esRutina(n);
    return (
      <button key={n.id} type="button" role="row" className={`gc-busq__fila${rutina ? " gc-busq__fila--rutina" : ""}`} style={{ "--c": URGENCIA[urg] ?? URGENCIA.verde }} onClick={() => onAbrir(n)} title="Ver detalle">
        {!agrupada && <span data-etq="Fecha">{fechaCorta(n.created_at)}</span>}
        <span data-etq="Hora" className="gc-busq__mono">{horaNovedad(n.created_at)}</span>
        <span className="gc-busq__tipo"><Resaltado texto={n.tipo} consulta={consulta} />{esAutomatica(n) && <small className="gc-busq__auto">auto</small>}</span>
        <span><Resaltado texto={n.instalacion?.nombre ?? "—"} consulta={consulta} /></span>
        {mostrarGuardia && <span><Resaltado texto={n.usuario?.nombre ?? "—"} consulta={consulta} /></span>}
        <span className="gc-busq__desc"><Resaltado texto={n.descripcion} consulta={consulta} /></span>
        <span><span className="gc-busq__urg">{rutina ? "rutina" : urg}</span></span>
      </button>
    );
  };
  const cabecera = (
    <div className="gc-busq__fila gc-busq__fila--cab" role="row">
      {!agrupada && <span>Fecha</span>}<span>Hora</span><span>Tipo</span><span>Instalación</span>{mostrarGuardia && <span>Guardia</span>}<span>Descripción</span><span>Urgencia</span>
    </div>
  );
  const clases = `gc-busq__tabla${mostrarGuardia ? "" : " gc-busq__tabla--sin-guardia"}${agrupada ? " gc-busq__tabla--sin-fecha" : ""}`;
  if (!agrupada) return <div className={clases} role="table" aria-label="Novedades">{cabecera}{filas.map(fila)}</div>;

  const dias = [];
  for (const n of filas) {
    const k = claveDia(n.created_at);
    const grupo = dias.find((d) => d.k === k);
    if (grupo) grupo.items.push(n); else dias.push({ k, items: [n] });
  }
  return (
    <div className={clases} role="table" aria-label="Novedades de la semana">
      {cabecera}
      {dias.map((d) => (
        <div key={d.k} role="rowgroup">
          <div className="gc-busq__dia">
            <strong>{DIA_LARGO.format(new Date(d.items[0].created_at)).replace(/\./g, "")}</strong>{d.k === hoy && <em>hoy</em>}
            <span>{d.items.length} {d.items.length === 1 ? "registro" : "registros"}</span>
          </div>
          {d.items.map(fila)}
        </div>
      ))}
    </div>
  );
}

/**
 * Buscador + filtros + tabla de resultados.
 * Sin búsqueda ni filtros muestra `children` (el carrusel semanal); con ellos, una tabla de todas las fechas.
 */
export function BusquedaNovedades({ items, onAbrir, children, filtrosActivos = TODOS_LOS_FILTROS, mostrarGuardia = true }) {
  const usa = (f) => filtrosActivos.includes(f);
  const [q, setQ] = useState("");
  const [filtros, setFiltros] = useState(FILTROS_VACIOS);
  const [panel, setPanel] = useState(false);

  const opciones = useMemo(() => {
    const unicos = (fn) => [...new Set(items.map(fn).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    return { instalaciones: unicos(n => n.instalacion?.nombre), guardias: unicos(n => n.usuario?.nombre), resolutores: unicos(n => n.responsable?.nombre) };
  }, [items]);

  const activos = Object.values(filtros).filter(Boolean).length;
  const buscando = q.trim() !== "" || activos > 0;

  const resultados = useMemo(() => {
    if (!buscando) return [];
    const nq = sinTildes(q).trim();
    return items.filter(n => {
      if (filtros.categoria === "incidencias" && esRutina(n)) return false;
      if (filtros.categoria === "rutina" && !esRutina(n)) return false;
      if (filtros.instalacion && n.instalacion?.nombre !== filtros.instalacion) return false;
      if (filtros.urgencia && (n.urgencia ?? "verde") !== filtros.urgencia) return false;
      if (filtros.guardia && n.usuario?.nombre !== filtros.guardia) return false;
      if (filtros.resolvio && n.responsable?.nombre !== filtros.resolvio) return false;
      if (!nq) return true;
      return sinTildes([n.descripcion, n.comentario_cierre, n.tipo, n.usuario?.nombre, n.instalacion?.nombre].join(" ")).includes(nq);
    }).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }, [items, q, filtros, buscando]);

  const limpiar = () => { setQ(""); setFiltros(FILTROS_VACIOS); };
  const poner = (k) => (e) => setFiltros(f => ({ ...f, [k]: e.target.value }));
  const chips = [
    filtros.categoria && ["categoria", CATEGORIAS[filtros.categoria]],
    filtros.instalacion && ["instalacion", filtros.instalacion],
    filtros.urgencia && ["urgencia", `Urgencia ${filtros.urgencia}`],
    filtros.guardia && ["guardia", filtros.guardia],
    filtros.resolvio && ["resolvio", `Resolvió ${filtros.resolvio}`],
  ].filter(Boolean);

  return (
    <div className="gc-busq">
      <div className="gc-busq__barra">
        <label className="gc-busq__campo">
          <Icon name="search" size={16} color={T.textMut} />
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={mostrarGuardia ? "Buscar por guardia, instalación o texto…" : "Buscar por tipo o texto…"} aria-label="Buscar novedades" />
          {q && <button type="button" aria-label="Borrar búsqueda" onClick={() => setQ("")}><Icon name="x" size={14} /></button>}
        </label>
        <button type="button" className={`gc-busq__filtros${panel || activos ? " gc-busq__filtros--on" : ""}`} aria-expanded={panel} onClick={() => setPanel(p => !p)}>
          <Icon name="sliders-vertical" size={16} /> Filtros{activos > 0 && <span className="gc-busq__insignia">{activos}</span>}
        </button>
      </div>

      {panel && (
        <div className="gc-busq__panel">
          {usa("categoria") && <label>Tipo de registro
            <select value={filtros.categoria} onChange={poner("categoria")}>
              <option value="">Todo</option><option value="incidencias">Incidencias resueltas</option><option value="rutina">Rondas y registros</option>
            </select>
          </label>}
          {usa("instalacion") && <label>Instalación
            <select value={filtros.instalacion} onChange={poner("instalacion")}>
              <option value="">Todas</option>{opciones.instalaciones.map(x => <option key={x}>{x}</option>)}
            </select>
          </label>}
          {usa("urgencia") && <label>Urgencia
            <select value={filtros.urgencia} onChange={poner("urgencia")}>
              <option value="">Todas</option><option value="rojo">Rojo</option><option value="amarillo">Amarillo</option><option value="verde">Verde</option>
            </select>
          </label>}
          {usa("guardia") && <label>Guardia
            <select value={filtros.guardia} onChange={poner("guardia")}>
              <option value="">Todos</option>{opciones.guardias.map(x => <option key={x}>{x}</option>)}
            </select>
          </label>}
          {usa("resolvio") && <label>Resuelta por
            <select value={filtros.resolvio} onChange={poner("resolvio")}>
              <option value="">Todos</option>{opciones.resolutores.map(x => <option key={x}>{x}</option>)}
            </select>
          </label>}
        </div>
      )}

      {buscando && (
        <div className="gc-busq__estado" aria-live="polite">
          {chips.map(([k, txt]) => (
            <button key={k} type="button" className="gc-busq__chip" onClick={() => setFiltros(f => ({ ...f, [k]: "" }))}>{txt} <Icon name="x" size={12} /></button>
          ))}
          <span>{resultados.length} {resultados.length === 1 ? "resultado" : "resultados"} · todas las fechas</span>
          <button type="button" className="gc-busq__limpiar" onClick={limpiar}>Limpiar</button>
        </div>
      )}

      {!buscando ? children : resultados.length === 0 ? (
        <div className="gc-busq__vacio">No se encontraron novedades con esos criterios.</div>
      ) : (
        <TablaNovedades filas={resultados} onAbrir={onAbrir} mostrarGuardia={mostrarGuardia} consulta={q} />
      )}
    </div>
  );
}
