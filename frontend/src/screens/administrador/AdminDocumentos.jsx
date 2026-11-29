import "../Grupo8Visual.css";
import * as Dialog from "@radix-ui/react-dialog";
import { Fragment, useCallback, useEffect, useState } from "react";
import { Selector } from "../../components/ui/Selector";
import { Aparecer } from "../../components/ui/Aparecer";
import { Esqueleto } from "../../components/ui/Esqueleto";
import { ResumenAnillo } from "../../components/ui/ResumenAnillo";
import { BarraFiltros, SinCoincidencias } from "../../components/ui/BarraFiltros";
import { leerSesion } from "../../services/almacenSesion";
import { api } from "../../services/api";
import { API_URL as API_BASE } from "../../config/api";
import { FONT, T } from "../../theme/theme";
import { Btn } from "../../components/ui/Btn";
import { Input } from "../../components/ui/Input";
import { Icon } from "../../components/ui/Icon";
import { SectionHeader } from "../../components/ui/SectionHeader";
import { SubirArchivo } from "../../components/ui/SubirArchivo";
import { Aviso } from "../../components/ui/Aviso";
import { formatearRut } from "../../utils/rut";
import { hace, fechaHora, normalizar, normalizarRut } from "../../utils/tiempo";

const TIPOS = { contrato: "Contrato", liquidacion: "Liquidación", os10: "Certificado OS-10", anexo: "Anexo", otro: "Otro" };
const FILTROS_BASE = [["todos", "Todos"], ["sin_contrato", "Sin contrato"], ["sin_os10", "Sin OS-10"], ["completos", "Completos"]];
const LIMITE_SERVIDOR = 200; // el servidor devuelve como máximo los 200 documentos más recientes
const SEMANA_MS = 7 * 24 * 3600 * 1000;

/** Estado documental de un guardia a partir de la lista completa de documentos. */
function resumenDe(guardia, docs) {
  const propios = docs.filter((d) => d.usuario_id === guardia.id);
  const cuenta = (...tipos) => propios.filter((d) => tipos.includes(d.tipo)).length;
  return {
    guardia, propios,
    contrato: cuenta("contrato") > 0,
    os10: cuenta("os10") > 0,
    liquidaciones: cuenta("liquidacion"),
    anexos: cuenta("anexo", "otro"),
    ultimo: propios[0]?.created_at ?? null, // el servidor los entrega del más nuevo al más antiguo
  };
}

/** Administración publica documentos para los guardias (contrato, liquidaciones, anexos...) y ve quién tiene qué. */
export function AdminDocumentos() {
  const [guardias, setGuardias] = useState([]);
  const [docs, setDocs] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [viendo, setViendo] = useState(null);   // id del guardia cuyos documentos se listan
  const [subiendo, setSubiendo] = useState(null); // null | { usuarioId } con el formulario abierto
  const [aviso, setAviso] = useState("");
  const [errorGeneral, setErrorGeneral] = useState("");
  const [ahora] = useState(() => Date.now()); // referencia fija para «esta semana»

  const cargarDocs = useCallback(async () => {
    try { setDocs(await api.get("/documentos")); }
    catch (err) { setErrorGeneral(err.message); }
  }, []);

  useEffect(() => {
    let vigente = true;
    Promise.all([
      api.get("/usuarios?rol=ggss&limit=200").then((a) => { if (vigente) setGuardias([...(a.data ?? [])].sort((x, y) => x.nombre.localeCompare(y.nombre))); }),
      api.get("/documentos").then((d) => { if (vigente) setDocs(d); }),
    ]).catch((err) => { if (vigente) setErrorGeneral(err.message); }).finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, []);

  const filas = guardias.map((g) => resumenDe(g, docs));
  const conContrato = filas.filter((f) => f.contrato).length;
  const sinContrato = filas.length - conContrato;
  const sinOs10 = filas.filter((f) => !f.os10).length;
  const completos = filas.filter((f) => f.contrato && f.os10).length;
  const recientes = docs.filter((d) => ahora - new Date(d.created_at).getTime() < SEMANA_MS).length;
  const cuentas = { todos: filas.length, sin_contrato: sinContrato, sin_os10: sinOs10, completos };
  const FILTROS = FILTROS_BASE.map(([id, etiqueta]) => ({ id, etiqueta, n: cuentas[id], alerta: id === "sin_contrato" || id === "sin_os10" }));

  const q = normalizar(busqueda);
  const qRut = normalizarRut(busqueda);
  const visibles = filas
    .filter((f) => filtro === "todos" || (filtro === "sin_contrato" && !f.contrato) || (filtro === "sin_os10" && !f.os10) || (filtro === "completos" && f.contrato && f.os10))
    .filter((f) => !q || normalizar(f.guardia.nombre).includes(q) || normalizar(f.guardia.instalacion_asignada?.nombre).includes(q) || (qRut && normalizarRut(f.guardia.rut).includes(qRut)));
  const hayFiltros = !!busqueda || filtro !== "todos";
  const guardiaViendo = filas.find((f) => f.guardia.id === viendo);

  return (
    <Aparecer className="g8-visual">
      <SectionHeader title="Documentos del personal" sub="Contratos, liquidaciones y certificados de cada guardia"
        action={{ label: "+ Subir documento", onClick: () => { setAviso(""); setSubiendo({ usuarioId: "" }); } }} />
      <Aviso mensaje={aviso} />
      {errorGeneral && <div role="alert" style={{ fontSize: 12, color: T.alert, marginBottom: 10 }}>{errorGeneral}</div>}

      {cargando ? <Esqueleto filas={3} alto={64} /> : (
        <>
          {filas.length > 0 && (
            <ResumenAnillo porcentaje={Math.round((conContrato / filas.length) * 100)} titulo="Guardias con contrato"
              sub={`${conContrato} de ${filas.length} con contrato publicado`}
              cifras={[
                { icono: "file-text", valor: sinContrato, etiqueta: "Sin contrato", tono: sinContrato ? "ambar" : "verde", onClick: sinContrato ? () => setFiltro("sin_contrato") : undefined },
                { icono: "shield-check", valor: sinOs10, etiqueta: "Sin certificado OS-10", tono: sinOs10 ? "ambar" : "verde", onClick: sinOs10 ? () => setFiltro("sin_os10") : undefined },
                { icono: "copy", valor: docs.length, etiqueta: docs.length >= LIMITE_SERVIDOR ? `Documentos (últimos ${LIMITE_SERVIDOR})` : "Documentos publicados", tono: "morado" },
                { icono: "clock", valor: recientes, etiqueta: "Subidos esta semana" },
              ]} />
          )}
          <BarraFiltros busqueda={busqueda} onBusqueda={setBusqueda} placeholder="Buscar por nombre, RUT o instalación…"
            filtros={FILTROS} filtro={filtro} onFiltro={setFiltro} etiquetaGrupo="Filtrar guardias por documentos" />

          {filas.length === 0 ? <div className="g8-vacio">No hay guardias para mostrar.</div>
            : visibles.length === 0 ? (
              <SinCoincidencias hayFiltros={hayFiltros} onLimpiar={() => { setBusqueda(""); setFiltro("todos"); }}>Ningún guardia coincide con la búsqueda o el filtro.</SinCoincidencias>
            ) : (
              <div className="disp-tabla-marco">
                <table className="disp-tabla disp-tabla--docs">
                  <thead>
                    <tr><th scope="col">Guardia</th><th scope="col">Contrato</th><th scope="col">Liquidaciones</th><th scope="col">Certificado OS-10</th><th scope="col">Anexos</th><th scope="col">Último documento</th><th scope="col"><span className="disp-tabla__sr">Acciones</span></th></tr>
                  </thead>
                  <tbody>
                    {visibles.map((f) => {
                      const g = f.guardia;
                      return (
                        <tr key={g.id} tabIndex={0} aria-label={`Ver documentos de ${g.nombre}`} onClick={() => setViendo(g.id)}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setViendo(g.id); } }}
                          className={`disp-tabla__fila disp-tabla__fila--click ${!f.contrato || !f.os10 ? "disp-tabla__fila--sinEquipo" : "disp-tabla__fila--operativa"}`}>
                          <td>
                            <div className="disp-tabla__nombre">{g.nombre}</div>
                            <div className="disp-tabla__sec">{[g.rut && formatearRut(g.rut), g.instalacion_asignada?.nombre].filter(Boolean).join(" · ")}</div>
                          </td>
                          <td>{f.contrato ? <span className="docs-ok"><Icon name="circle-check" size={14} />Publicado</span> : <span className="disp-tabla__alerta"><Icon name="triangle-alert" size={13} color={T.yellow} />Falta</span>}</td>
                          <td>{f.liquidaciones || <span className="disp-tabla__sec">—</span>}</td>
                          <td>{f.os10 ? <span className="docs-ok"><Icon name="circle-check" size={14} />Al día</span> : <span className="disp-tabla__alerta"><Icon name="triangle-alert" size={13} color={T.yellow} />Falta</span>}</td>
                          <td>{f.anexos || <span className="disp-tabla__sec">—</span>}</td>
                          <td className="disp-tabla__sec" title={fechaHora(f.ultimo)} style={{ marginTop: 0 }}>{hace(f.ultimo, "sin documentos")}</td>
                          <td className="disp-tabla__acciones" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                            <Btn variant="outline" onClick={() => setViendo(g.id)} style={{ minHeight: 32, fontSize: 12 }}>Ver</Btn>
                            <Btn variant="morado" onClick={() => { setAviso(""); setSubiendo({ usuarioId: g.id }); }} style={{ minHeight: 32, fontSize: 12 }}>Subir</Btn>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
        </>
      )}

      {guardiaViendo && (
        <VentanaDocumentos fila={guardiaViendo} onCerrar={() => setViendo(null)}
          onSubir={() => { setSubiendo({ usuarioId: guardiaViendo.guardia.id }); setViendo(null); }} />
      )}
      {subiendo && (
        <VentanaSubir guardias={guardias} usuarioIdInicial={subiendo.usuarioId} onCerrar={() => setSubiendo(null)}
          onPublicado={async () => { setSubiendo(null); setAviso("Documento publicado. El guardia ya puede descargarlo."); await cargarDocs(); }} />
      )}
    </Aparecer>
  );
}

function Ventana({ titulo, onCerrar, children }) {
  return (
    <Dialog.Root open onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="responsive-modal-overlay dialogo-overlay" style={{
          position: "fixed", inset: 0, background: "rgba(0,14,14,0.86)", backdropFilter: "blur(6px)",
          display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1100, padding: 16,
        }}>
          <Dialog.Content className="responsive-modal docs-ventana" aria-describedby={undefined}>
            <div className="docs-ventana__cab">
              <Dialog.Title className="docs-ventana__titulo">{titulo}</Dialog.Title>
              <Dialog.Close className="ficha__cerrar" aria-label="Cerrar"><Icon name="x" size={18} /></Dialog.Close>
            </div>
            {children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function VentanaDocumentos({ fila, onCerrar, onSubir }) {
  const { guardia, propios } = fila;
  return (
    <Ventana titulo={guardia.nombre} onCerrar={onCerrar}>
      <div className="disp-tabla__sec" style={{ marginBottom: 12 }}>{[guardia.rut && formatearRut(guardia.rut), guardia.instalacion_asignada?.nombre].filter(Boolean).join(" · ")}</div>
      {propios.length === 0 && <div className="ficha__nota">Este guardia aún no tiene documentos.</div>}
      {propios.map((d) => (
        <div key={d.id} className="ficha__fila" style={{ borderLeftColor: d.url_firmada ? T.accent : T.border }}>
          <div className="ficha__fila-main">
            <b><Icon name="file-text" size={14} /> {d.nombre}</b>
            <small>{TIPOS[d.tipo] ?? d.tipo} · {fechaHora(d.created_at)}{d.autor?.nombre ? ` · ${d.autor.nombre}` : ""}</small>
          </div>
          {d.url_firmada && <a href={d.url_firmada} target="_blank" rel="noreferrer" className="docs-abrir">Abrir ›</a>}
        </div>
      ))}
      <div style={{ marginTop: 14 }}><Btn variant="morado" full onClick={onSubir}>Subir documento a {guardia.nombre.split(" ")[0]}</Btn></div>
    </Ventana>
  );
}

function VentanaSubir({ guardias, usuarioIdInicial, onCerrar, onPublicado }) {
  const [usuarioId, setUsuarioId] = useState(usuarioIdInicial);
  const [tipo, setTipo] = useState("contrato");
  const [nombre, setNombre] = useState("");
  const [archivo, setArchivo] = useState(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const subir = async () => {
    setError("");
    setOcupado(true);
    try {
      const form = new FormData();
      form.append("usuario_id", usuarioId);
      form.append("tipo", tipo);
      if (nombre.trim()) form.append("nombre", nombre.trim());
      form.append("archivo", archivo);
      const res = await fetch(`${API_BASE}/documentos`, {
        method: "POST", headers: { Authorization: `Bearer ${leerSesion("gc_token")}` }, body: form,
      });
      const cuerpo = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(cuerpo.error || `Error ${res.status}`);
      await onPublicado();
    } catch (err) {
      setError(err.message);
      setOcupado(false);
    }
  };

  return (
    <Ventana titulo="Subir documento" onCerrar={onCerrar}>
      <label style={{ display: "block", fontSize: 12, color: T.textSec, marginBottom: 6 }}>Guardia</label>
      <div style={{ marginBottom: 16 }}><Selector bloque etiqueta="Guardia" value={usuarioId || "__todos__"} onChange={(valor) => setUsuarioId(valor === "__todos__" ? "" : valor)} opciones={[{ valor: "__todos__", etiqueta: "Selecciona un guardia" }, ...guardias.map((g) => ({ valor: g.id, etiqueta: g.nombre }))]} /></div>
      <label style={{ display: "block", fontSize: 12, color: T.textSec, marginBottom: 6 }}>Tipo</label>
      <div style={{ marginBottom: 16 }}><Selector bloque etiqueta="Tipo" value={tipo} onChange={setTipo} opciones={Object.entries(TIPOS).map(([id, label]) => ({ valor: id, etiqueta: label }))} /></div>
      <Input label="Nombre del documento (opcional)" value={nombre} onChange={setNombre} maxLength={100} placeholder="Ej. Liquidación marzo 2026" />
      <SubirArchivo label="Archivo" archivo={archivo} onChange={setArchivo} onError={setError} />
      <Btn onClick={subir} loading={ocupado} disabled={!archivo || !usuarioId} full>Publicar documento</Btn>
      {error && <div role="alert" style={{ fontSize: 12, color: T.alert, marginTop: 10 }}>{error}</div>}
    </Ventana>
  );
}
