import "../Grupo8Visual.css";
import { Selector } from "../../components/ui/Selector";
import { Aparecer } from "../../components/ui/Aparecer";
import { Esqueleto } from "../../components/ui/Esqueleto";
import "./AdminVisual.css";
import { ResumenAnillo } from "../../components/ui/ResumenAnillo";
import { Icon } from "../../components/ui/Icon";
import { useEffect, useState } from "react";
import { FONT, T } from "../../theme/theme";
import { Badge } from "../../components/ui/Badge";
import { SectionHeader } from "../../components/ui/SectionHeader";
import { Btn } from "../../components/ui/Btn";
import { BarraFiltros } from "../../components/ui/BarraFiltros";
import { normalizar } from "../../utils/tiempo";
import { api } from "../../services/api";
import { API_URL } from "../../config/api";
import { useAuth } from "../../context/authCtx";

// Etiquetas legibles de cada acción registrada y su categoría. Lo no listado se muestra con el nombre
// de la acción en palabras ("subir_documento" → "Subir documento") dentro de Gestión.
const ACCIONES = {
  login: ["Inicio de sesión", "acceso"], login_2fa: ["Verificación en dos pasos", "acceso"], enviar_2fa_email: ["Código enviado por correo", "acceso"],
  activar_2fa: ["2FA activado", "seguridad"], reiniciar_2fa: ["2FA reiniciado", "seguridad"], cambio_password: ["Cambio de contraseña", "seguridad"],
  reset_password: ["Contraseña restablecida", "seguridad"], solicitar_reset_password: ["Restablecimiento solicitado", "seguridad"],
  canjear_codigo_dispositivo: ["Código de equipo canjeado", "equipos"], confirmar_invitacion_dispositivo: ["Invitación de equipo abierta", "equipos"],
  crear_codigo_dispositivo: ["Código de equipo creado", "equipos"], enrolar_dispositivo: ["Equipo enrolado", "equipos"],
  invitar_dispositivo: ["Equipo invitado", "equipos"], reenviar_invitacion_dispositivo: ["Invitación reenviada", "equipos"],
  revocar_dispositivo: ["Equipo revocado", "equipos"], invitar_dispositivo_plataforma: ["Equipo principal invitado", "equipos"],
  revocar_dispositivo_plataforma: ["Equipo revocado por plataforma", "equipos"],
  crear_empresa: ["Empresa creada", "gestion"], activar_empresa: ["Empresa reactivada", "gestion"], suspender_empresa: ["Empresa suspendida", "gestion"],
  crear: ["Registro creado", "gestion"], editar: ["Registro editado", "gestion"], desactivar: ["Registro desactivado", "gestion"],
  escalar: ["Novedad escalada", "gestion"], resolver: ["Novedad resuelta", "gestion"], revisar_marcaje: ["Marcaje revisado", "gestion"], reenviar_marcaje: ["Marcaje reenviado a revisión", "gestion"],
  crear_pauta_4x4: ["Pauta 4x4 creada", "gestion"], subir_documento: ["Documento subido", "gestion"],
};
const CATEGORIAS = {
  gestion: { texto: "Gestión", color: "accent" },
  equipos: { texto: "Equipos", color: "focus" },
  seguridad: { texto: "Seguridad", color: "yellow" },
  acceso: { texto: "Acceso", color: null },
};
const TABLAS = {
  usuarios: "Usuario", dispositivos: "Equipo", novedades: "Novedad", turnos: "Turno", instalaciones: "Instalación",
  empresas: "Empresa", documentos: "Documento", asistencias: "Marcaje",
};
// Filtro por tipo (en vez de uno por cada acción): "relevantes" excluye los accesos, que son ruido.
const TIPOS = [
  ["relevantes", "Relevantes (sin accesos)"], ["gestion", "Gestión"], ["equipos", "Equipos"],
  ["seguridad", "Seguridad"], ["acceso", "Accesos"], ["todo", "Todo"],
];
const accionesDe = (tipo) => {
  if (tipo === "todo") return "";
  const categorias = tipo === "relevantes" ? ["gestion", "equipos", "seguridad"] : [tipo];
  return Object.entries(ACCIONES).filter(([, [, c]]) => categorias.includes(c)).map(([k]) => k).join(",");
};
const clave = (a) => String(a ?? "").toLowerCase();
const describir = (a) => {
  const k = clave(a);
  if (ACCIONES[k]) return { texto: ACCIONES[k][0], categoria: ACCIONES[k][1] };
  const palabras = k.replace(/_/g, " ").trim();
  return { texto: palabras ? palabras[0].toUpperCase() + palabras.slice(1) : "—", categoria: "gestion" };
};

export function AdminAuditoria() {
  const { token } = useAuth();
  const [logs, setLogs] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const FILTROS_INICIALES = { usuario_id: "", accion: "relevantes", fecha_inicio: "", fecha_fin: "" };
  const [filtros, setFiltros] = useState(FILTROS_INICIALES);
  const [busqueda, setBusqueda] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [exportando, setExportando] = useState(false);
  const [error, setError] = useState("");
  const query = new URLSearchParams(Object.entries({ ...filtros, accion: accionesDe(filtros.accion) }).filter(([, valor]) => valor)).toString();
  useEffect(() => {
    api.get("/usuarios?limit=200").then(res => setUsuarios(res.data ?? [])).catch(() => {});
  }, []);
  useEffect(() => {
    let vigente = true;
    const cargar = async () => {
      setLoading(true); setError("");
      try {
        const res = await api.get(`/auditoria?${query}&page=${page}`);
        if (vigente) { setLogs(res.data ?? []); setTotalPages(res.totalPages ?? 0); }
      } catch (e) { if (vigente) setError(e.message); }
      finally { if (vigente) setLoading(false); }
    };
    cargar(); return () => { vigente = false; };
  }, [query, page]);
  const exportar = async () => {
    setExportando(true); setError("");
    try {
      const res = await fetch(`${API_URL}/auditoria/pdf?${query}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) {
        const fallo = await res.json().catch(() => ({}));
        throw new Error(fallo.error || "No se pudo exportar la bitácora.");
      }
      const url = URL.createObjectURL(await res.blob());
      const enlace = document.createElement("a");
      enlace.href = url; enlace.download = "bitacora-auditoria.pdf"; document.body.appendChild(enlace); enlace.click(); enlace.remove();
      URL.revokeObjectURL(url);
    } catch (e) { setError(e.message); }
    finally { setExportando(false); }
  };
  const campo = { minWidth: 0, boxSizing: "border-box", height: 40, padding: "0 10px", background: T.bgInput, color: T.text, border: `1px solid ${T.border}`, borderRadius: 10, fontFamily: FONT.ui, fontSize: 13 };
  const cambiar = (clave, valor) => { setFiltros((prev) => ({ ...prev, [clave]: valor })); setPage(1); };
  const hayFiltros = JSON.stringify(filtros) !== JSON.stringify(FILTROS_INICIALES) || !!busqueda;
  const limpiar = () => { setFiltros(FILTROS_INICIALES); setBusqueda(""); setPage(1); };
  const termino = normalizar(busqueda);
  const visibles = !termino ? logs : logs.filter((l) => normalizar([
    describir(l.accion).texto, l.usuario?.nombre ?? "Sistema", TABLAS[l.tabla_afectada] ?? l.tabla_afectada, l.registro_id, l.ip_address,
  ].join(" ")).includes(termino));
  return (
    <Aparecer className="admin-screen admin-visual adminauditoria g8-visual">
      <SectionHeader title="Auditoría" action={{ label: exportando ? "Exportando…" : <><Icon name="download" size={16} />{" Exportar PDF"}</>, onClick: () => !exportando && !loading && exportar() }} />
      {!loading && !error && logs.length > 0 && (() => {
        const cuenta = (id) => logs.filter(l => describir(l.accion).categoria === id).length;
        const relevantes = logs.length - cuenta("acceso");
        const verTipo = (tipo) => () => cambiar("accion", tipo);
        return (
          <ResumenAnillo porcentaje={Math.round((relevantes / logs.length) * 100)} titulo="Registros relevantes"
            sub={`${relevantes} de ${logs.length} en esta página`}
            cifras={[
              { icono: "clock", valor: cuenta("gestion"), etiqueta: "Gestión", onClick: verTipo("gestion") },
              { icono: "monitor", valor: cuenta("equipos"), etiqueta: "Equipos", tono: "morado", onClick: verTipo("equipos") },
              { icono: "shield-check", valor: cuenta("seguridad"), etiqueta: "Seguridad", tono: "verde", onClick: verTipo("seguridad") },
              { icono: "key-round", valor: cuenta("acceso"), etiqueta: "Accesos", onClick: verTipo("acceso") },
            ]} />
        );
      })()}
      <BarraFiltros busqueda={busqueda} onBusqueda={setBusqueda} placeholder="Buscar en esta página por acción, usuario o referencia…"
        filtros={TIPOS.map(([id, etiqueta]) => ({ id, etiqueta }))} filtro={filtros.accion} onFiltro={(v) => cambiar("accion", v)} etiquetaGrupo="Filtrar por tipo de registro" />
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <div style={{ flex: "0 0 230px" }}>
          <Selector bloque etiqueta="Usuario" value={filtros.usuario_id || "__todos__"} onChange={(valor) => cambiar("usuario_id", valor === "__todos__" ? "" : valor)}
            opciones={[{ valor: "__todos__", etiqueta: "Todos los usuarios" }, ...usuarios.map((u) => ({ valor: u.id, etiqueta: u.nombre }))]} />
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: T.textSec }}>Desde
          <input type="date" aria-label="Desde" value={filtros.fecha_inicio} max={filtros.fecha_fin || undefined} onChange={(e) => cambiar("fecha_inicio", e.target.value)} style={campo} />
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: T.textSec }}>Hasta
          <input type="date" aria-label="Hasta" value={filtros.fecha_fin} min={filtros.fecha_inicio || undefined} onChange={(e) => cambiar("fecha_fin", e.target.value)} style={campo} />
        </label>
        {hayFiltros && <button type="button" className="gc-filtro" onClick={limpiar}>Limpiar filtros</button>}
      </div>
      {error && <p role="alert" style={{ color: T.red }}>{error}</p>}
      {loading && <Esqueleto filas={3} alto={64} />}
      {!loading && !error && (
        <div className="disp-tabla-marco">
          <table className="disp-tabla">
            <thead>
              <tr><th scope="col">Fecha</th><th scope="col">Tipo</th><th scope="col">Acción</th><th scope="col">Usuario</th><th scope="col">Sobre</th><th scope="col">Referencia</th></tr>
            </thead>
            <tbody>
              {!visibles.length && <tr><td colSpan={6} className="disp-tabla__vacio">Sin registros para estos filtros.</td></tr>}
              {visibles.map(l => {
                const { texto, categoria } = describir(l.accion);
                const cat = CATEGORIAS[categoria];
                return (
                  <tr key={l.id} className={`disp-tabla__fila disp-tabla__fila--acc-${categoria}`}>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <time dateTime={l.created_at} style={{ fontFamily: FONT.mono, fontSize: 12 }}>
                        {new Date(l.created_at).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" })}
                      </time>
                    </td>
                    <td>{cat.color ? <Badge color={cat.color}>{cat.texto}</Badge> : <span className="disp-tabla__sec">{cat.texto}</span>}</td>
                    <td><div className="disp-tabla__nombre">{texto}</div></td>
                    <td>{l.usuario?.nombre ?? "Sistema"}</td>
                    <td className="disp-tabla__sec" style={{ marginTop: 0 }}>{TABLAS[l.tabla_afectada] ?? l.tabla_afectada ?? "—"}</td>
                    <td title={`ID ${l.registro_id ?? "—"}`} style={{ fontFamily: FONT.mono, fontSize: 11, color: T.textMut, whiteSpace: "nowrap" }}>
                      {l.registro_id ? `#${String(l.registro_id).slice(-6)}` : ""}{l.ip_address ? ` · IP ${l.ip_address}` : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {totalPages > 1 && <div className="action-wrap" style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12 }}>
        <Btn variant="ghost" disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)}>Anterior</Btn>
        <span>{page} / {totalPages}</span>
        <Btn variant="ghost" disabled={page >= totalPages || loading} onClick={() => setPage(p => p + 1)}>Siguiente</Btn>
      </div>}
    </Aparecer>
  );
}
