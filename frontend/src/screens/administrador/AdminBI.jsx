import { useEffect, useMemo, useState } from "react";
import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable } from "@tanstack/react-table";
import { FONT, T } from "../../theme/theme";
import { ResumenAnillo } from "../../components/ui/ResumenAnillo";
import { Badge } from "../../components/ui/Badge";
import { SectionHeader } from "../../components/ui/SectionHeader";
import { Btn } from "../../components/ui/Btn";
import { GraficoCoberturaDiaria, GraficoNovedades } from "../../components/ui/Graficos";
import { api } from "../../services/api";
import { formatearRut } from "../../utils/rut";
import { agruparPorInstalacion } from "../../utils/unirResumenMensual";
import { Selector } from "../../components/ui/Selector";
import { Tip } from "../../components/ui/Tip";
import { AnimatePresence, motion as Motion } from "framer-motion";
import { Segmentado } from "../../components/ui/Segmentado";
import { Esqueleto } from "../../components/ui/Esqueleto";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const TRIMESTRES = ["T1 (ene–mar)", "T2 (abr–jun)", "T3 (jul–sep)", "T4 (oct–dic)"];

const pct = (parte, total) => (total > 0 ? Math.round((parte / total) * 100) : 0);
const card = { background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: 16 };
const titulo = { margin: "0 0 12px", fontSize: 13, fontWeight: 600, color: T.textSec, fontFamily: FONT.ui };

/** Barra horizontal simple: el ancho es la proporción respecto al máximo. */
function Barra({ valor, max, color }) {
  return (
    <div style={{ background: T.bg, borderRadius: 4, height: 8, overflow: "hidden" }}>
      <div style={{ width: `${max > 0 ? Math.round((valor / max) * 100) : 0}%`, height: "100%", background: color }} />
    </div>
  );
}

export function AdminBI() {
  const hoy = new Date();
  const [mes, setMes] = useState(hoy.getMonth() + 1);
  const [anio, setAnio] = useState(hoy.getFullYear());
  const [instSel, setInstSel] = useState(null); // instalación abierta en la ventana de guardias
  const [vista, setVista] = useState("mensual");
  const [trimestre, setTrimestre] = useState(Math.floor(hoy.getMonth() / 3) + 1);
  const [estado, setEstado] = useState(null);
  const [semana, setSemana] = useState([]);
  const [mensual, setMensual] = useState([]);
  const [diario, setDiario] = useState([]); // cobertura por día y por instalación
  const [error, setError] = useState("");
  const [cargadoPara, setCargadoPara] = useState(""); // período cuyos datos ya llegaron

  // Indicadores de hoy y de la semana: se refrescan solos cada minuto.
  useEffect(() => {
    let activo = true;
    const cargar = async () => {
      try {
        const [e, s] = await Promise.all([api.get("/reportes/estado"), api.get("/reportes/semana")]);
        if (activo) { setEstado(e); setSemana(Array.isArray(s) ? s : []); setError(""); }
      } catch (err) { if (activo) setError(err.message); }
    };
    cargar();
    const id = setInterval(cargar, 60000);
    return () => { activo = false; clearInterval(id); };
  }, []);

  const trimestral = vista === "trimestral";
  const clave = `${vista}-${trimestral ? trimestre : mes}-${anio}`;
  const periodo = trimestral ? `${TRIMESTRES[trimestre - 1].slice(0, 2)} de ${anio}` : `${MESES[mes - 1]} de ${anio}`;

  useEffect(() => {
    let activo = true;
    const primerMes = trimestral ? (trimestre - 1) * 3 + 1 : mes;
    const consulta = `mes=${primerMes}&anio=${anio}&meses=${trimestral ? 3 : 1}`;
    api.get(`/reportes/mensual/diario?${consulta}`)
      .then((r) => { if (activo) setDiario(Array.isArray(r) ? r : []); })
      .catch(() => { if (activo) setDiario([]); });
    api.get(`/reportes/mensual/guardias?${consulta}`)
      .then((r) => { if (activo) { setMensual(Array.isArray(r) ? r : []); setError(""); } })
      .catch((err) => { if (activo) setError(err.message); })
      .finally(() => { if (activo) setCargadoPara(clave); });
    return () => { activo = false; };
  }, [clave, trimestral, trimestre, mes, anio]);

  const cargando = cargadoPara !== clave;
  const asistieron = (estado?.presentes ?? 0) + (estado?.tardios ?? 0);
  // Guardias que deberían estar trabajando: turnos ya iniciados, sin contar vacaciones ni ausencias aprobadas
  const iniciados = (estado?.totalTurnos ?? 0) - (estado?.porIniciar ?? 0) - (estado?.conAusencia ?? 0);
  const instalaciones = useMemo(() => agruparPorInstalacion(mensual), [mensual]);
  const [orden, setOrden] = useState([{ id: "cobertura", desc: false }]); // primero lo más bajo
  const columnas = useMemo(() => [
    { accessorKey: "instalacion", header: "Instalación" },
    { accessorKey: "guardias", header: "Guardias" },
    { accessorKey: "cobertura", header: "Cobertura" },
    { accessorKey: "turnos_cubiertos", header: "Cubiertos / turnos" },
    { accessorKey: "promedio_retraso_min", header: "Retraso prom." },
    { accessorKey: "promedio_horas", header: "Horas prom." },
    { accessorKey: "novedades", header: "Novedades" },
  ], []);
  // TanStack Table no es compatible con el compilador de React (solo avisa); no se memoriza nada a mano aquí.
  // eslint-disable-next-line react-hooks/incompatible-library
  const tabla = useReactTable({
    data: instalaciones, columns: columnas, state: { sorting: orden }, onSortingChange: setOrden,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(),
  });
  const instAbierta = instalaciones.find((i) => i.instalacion_id === instSel) ?? null;
  const diasInst = diario.filter((d) => d.instalacion_id === instSel);
  const guardiasInst = instAbierta ? mensual.filter((g) => g.instalacion_id === instSel) : [];

  useEffect(() => {
    if (instSel === null) return;
    const cerrar = (e) => { if (e.key === "Escape") setInstSel(null); };
    window.addEventListener("keydown", cerrar);
    return () => window.removeEventListener("keydown", cerrar);
  }, [instSel]);
  const totales = useMemo(() => mensual.reduce((t, f) => ({
    turnos: t.turnos + f.turnos_programados, turnos_cubiertos: t.turnos_cubiertos + f.turnos_cubiertos,
    novedades: t.novedades + f.novedades, retraso: t.retraso + f.promedio_retraso_min * f.turnos_cubiertos,
  }), { turnos: 0, turnos_cubiertos: 0, novedades: 0, retraso: 0 }), [mensual]);
  const bajas = instalaciones.filter((i) => i.cobertura < 70).length;
  const anios = [hoy.getFullYear(), hoy.getFullYear() - 1];

  return (
    <div>
      <SectionHeader title="Indicadores" />
      {error && <div style={{ ...card, color: T.red, marginBottom: 12, fontSize: 13 }}>{error}</div>}

      <h3 style={titulo}>Hoy</h3>
      <ResumenAnillo porcentaje={estado && iniciados > 0 ? pct(asistieron, iniciados) : 0} titulo="Asistencia de hoy"
        sub={!estado ? "Cargando…" : iniciados > 0 ? `${asistieron} de ${iniciados} guardias con turno iniciado` : "Aún no inicia ningún turno"}
        alerta={!!estado?.ausentes}
        cifras={[
          { icono: "calendar-days", valor: estado?.totalTurnos ?? "—", etiqueta: "Turnos de hoy" },
          { icono: "triangle-alert", valor: estado?.ausentes ?? "—", etiqueta: "Ausentes", tono: estado?.ausentes ? "ambar" : "verde" },
          { icono: "clock", valor: estado?.porIniciar ?? "—", etiqueta: "Por iniciar" },
          { icono: "user-round-check", valor: estado && asistieron > 0 ? `${pct(estado.presentes, asistieron)}%` : "—", etiqueta: estado?.tardios ? `Puntualidad · ${estado.tardios} tarde` : "Puntualidad", tono: estado?.tardios ? "ambar" : "verde" },
        ]} />
      <div style={{ marginBottom: 20 }} />

      <div style={{ ...card, marginBottom: 20 }}>
        <h3 style={titulo}>Novedades de los últimos 7 días</h3>
        {semana.length === 0 ? <div style={{ fontSize: 12, color: T.textMut }}>Sin datos.</div> : <GraficoNovedades semana={semana} />}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
        <h3 style={{ ...titulo, margin: 0 }}>{trimestral ? "Resumen trimestral" : "Resumen mensual"}</h3>
        <div style={{ display: "flex", gap: 8 }}>
          <Segmentado etiqueta="Vista" value={vista} onChange={setVista} opciones={[{ valor: "mensual", etiqueta: "Mensual" }, { valor: "trimestral", etiqueta: "Trimestral" }]} />
          {trimestral
            ? <Selector etiqueta="Trimestre" value={trimestre} onChange={setTrimestre} opciones={TRIMESTRES.map((t, i) => ({ valor: i + 1, etiqueta: t }))} />
            : <Selector etiqueta="Mes" value={mes} onChange={setMes} capitalizar opciones={MESES.map((m, i) => ({ valor: i + 1, etiqueta: m }))} />}
          <Selector etiqueta="Año" value={anio} onChange={setAnio} opciones={anios.map((x) => ({ valor: x, etiqueta: String(x) }))} />
        </div>
      </div>
      <ResumenAnillo porcentaje={pct(totales.turnos_cubiertos, totales.turnos)} titulo={`Cobertura ${trimestral ? "del trimestre" : "del mes"}`}
        sub={`${totales.turnos_cubiertos} de ${totales.turnos} turnos cubiertos`} alerta={bajas > 0}
        cifras={[
          { icono: "clock", valor: totales.turnos_cubiertos ? `${Math.round(totales.retraso / totales.turnos_cubiertos)} min` : "—", etiqueta: "Retraso promedio" },
          { icono: "bell", valor: totales.novedades, etiqueta: "Novedades" },
          { icono: "triangle-alert", valor: bajas, etiqueta: "Instalaciones bajo 70%", tono: bajas ? "ambar" : "verde" },
        ]} />
      <div style={{ marginBottom: 12 }} />
      <div className="disp-tabla-marco">
        {cargando ? <Esqueleto filas={4} alto={16} />
          : mensual.length === 0 ? <div style={{ padding: 16, fontSize: 12, color: T.textMut }}>No hay turnos programados en {periodo}.</div>
          : (
            <table className="disp-tabla">
              <thead>
                {tabla.getHeaderGroups().map((grupo) => (
                  <tr key={grupo.id}>
                    {grupo.headers.map((h) => {
                      const orden = h.column.getIsSorted();
                      return (
                        <th key={h.id} aria-sort={orden === "asc" ? "ascending" : orden === "desc" ? "descending" : "none"}
                          style={{ padding: 0 }}>
                          <button type="button" onClick={h.column.getToggleSortingHandler()} style={{
                            display: "flex", alignItems: "center", gap: 4, width: "100%", padding: "10px 14px", background: "none", border: 0,
                            color: orden ? T.text : T.textSec, font: "inherit", fontWeight: 600, cursor: "pointer", textAlign: "left",
                          }}>
                            {flexRender(h.column.columnDef.header, h.getContext())}
                            <span aria-hidden="true" style={{ fontSize: 10, width: 10, color: T.accent }}>{orden === "asc" ? "▲" : orden === "desc" ? "▼" : ""}</span>
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody>
                {tabla.getRowModel().rows.map((fila) => {
                  const f = fila.original;
                  return (
                    <tr key={f.instalacion_id} role="button" tabIndex={0}
                      className={`disp-tabla__fila disp-tabla__fila--click ${f.cobertura >= 90 ? "disp-tabla__fila--operativa" : f.cobertura >= 70 ? "disp-tabla__fila--sinEquipo" : "disp-tabla__fila--suspendida"}`} onClick={() => setInstSel(f.instalacion_id)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setInstSel(f.instalacion_id); } }}
                      >
                      <td style={{ fontWeight: 600, maxWidth: 240 }}>
                        <Tip texto={f.instalacion}><span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.instalacion}</span></Tip>
                      </td>
                      <td style={{ fontFamily: FONT.mono }}>{f.guardias}</td>
                      <td style={{ minWidth: 140 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <Tip texto={`${f.turnos_cubiertos} de ${f.turnos_programados} turnos cubiertos`}>
                            <div style={{ flex: 1 }}><Barra valor={f.cobertura} max={100} color={f.cobertura >= 90 ? T.accent : f.cobertura >= 70 ? T.yellow : T.red} /></div>
                          </Tip>
                          <span style={{ fontFamily: FONT.mono, width: 38, textAlign: "right" }}>{f.cobertura}%</span>
                        </div>
                      </td>
                      <td style={{ fontFamily: FONT.mono }}>{f.turnos_cubiertos}/{f.turnos_programados}</td>
                      <td style={{ padding: "10px 14px", borderBottom: `1px solid ${T.border}` }}>
                        {f.turnos_cubiertos === 0 ? "—" : f.promedio_retraso_min > 0 ? <Badge color="yellow">{f.promedio_retraso_min} min</Badge> : <Badge color="accent">Puntual</Badge>}
                      </td>
                      <td style={{ fontFamily: FONT.mono }}>{f.turnos_cubiertos === 0 ? "—" : `${f.promedio_horas} h`}</td>
                      <td style={{ fontFamily: FONT.mono }}>{f.novedades}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
      </div>
      <AnimatePresence>
      {instAbierta && (
        <Motion.div key="modal-instalacion" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} role="dialog" aria-modal="true" aria-label={`Guardias de ${instAbierta.instalacion}`} onClick={() => setInstSel(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(14,23,20,0.88)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 16 }}>
          <Motion.div initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: 0.98 }} transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }} onClick={(e) => e.stopPropagation()}
            style={{ background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: T.radius, width: "100%", maxWidth: 820, maxHeight: "88vh", display: "flex", flexDirection: "column", boxShadow: "0 16px 40px rgba(0,0,0,0.6)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, padding: "16px 18px", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 16, color: T.focusText }}>{instAbierta.instalacion}</div>
                <div style={{ fontSize: 12, color: T.textSec, marginTop: 2 }}>
                  {trimestral ? TRIMESTRES[trimestre - 1] : MESES[mes - 1]} {anio} · {guardiasInst.length} guardia{guardiasInst.length !== 1 ? "s" : ""}
                </div>
              </div>
              <Btn variant="outline" onClick={() => setInstSel(null)} style={{ minHeight: 36, padding: "0 14px", fontSize: 13 }}>Cerrar</Btn>
            </div>
            <div style={{ overflow: "auto", padding: 16 }}>
              {diasInst.length > 1 && (
                <div style={{ marginBottom: 14 }}>
                  <h4 style={{ ...titulo, margin: "0 0 6px", fontSize: 12 }}>Cobertura por día</h4>
                  <GraficoCoberturaDiaria dias={diasInst} />
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 340px), 1fr))", gap: 10 }}>
              {guardiasInst.map((g) => (
                <div key={g.usuario_id} style={{ background: T.bg, border: `1px solid ${T.border}`, borderLeft: `3px solid ${g.cobertura >= 90 ? T.accent : g.cobertura >= 70 ? T.yellow : T.red}`, borderRadius: T.radius, padding: 14 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, color: T.text }}>{g.guardia}</div>
                  {g.rut && <div style={{ fontSize: 11, color: T.textMut, fontFamily: FONT.mono, marginTop: 2 }}>{formatearRut(g.rut)}</div>}
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12 }}>
                    <div style={{ flex: 1 }}><Barra valor={g.cobertura} max={100} color={g.cobertura >= 90 ? T.accent : g.cobertura >= 70 ? T.yellow : T.red} /></div>
                    <span style={{ fontFamily: FONT.mono, fontSize: 12, width: 38, textAlign: "right" }}>{g.cobertura}%</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "10px 12px", marginTop: 12 }}>
                    {[
                      ["Cubiertos / turnos", `${g.turnos_cubiertos}/${g.turnos_programados}`],
                      ["Retraso prom.", g.turnos_cubiertos === 0 ? "—" : g.promedio_retraso_min > 0 ? `${g.promedio_retraso_min} min` : "Puntual"],
                      ["Horas prom.", g.turnos_cubiertos === 0 ? "—" : `${g.promedio_horas} h`],
                      ["Novedades", g.novedades],
                    ].map(([etiqueta, valor]) => (
                      <div key={etiqueta}>
                        <div style={{ fontSize: 10, color: T.textMut }}>{etiqueta}</div>
                        <div style={{ fontSize: 14, fontFamily: FONT.mono, color: T.text, marginTop: 2 }}>{valor}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              </div>
            </div>
          </Motion.div>
        </Motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}
