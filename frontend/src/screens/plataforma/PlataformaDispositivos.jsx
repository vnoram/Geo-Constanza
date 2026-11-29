import { Aparecer } from "../../components/ui/Aparecer";
import { Esqueleto } from "../../components/ui/Esqueleto";
import { Fragment, useCallback, useEffect, useState } from "react";
import { T, FONT } from "../../theme/theme";
import { Btn } from "../../components/ui/Btn";
import { Badge } from "../../components/ui/Badge";
import { Dialogo } from "../../components/ui/Dialogo";
import { Icon } from "../../components/ui/Icon";
import { SectionHeader } from "../../components/ui/SectionHeader";
import { api } from "../../services/api";
import { Aviso } from "../../components/ui/Aviso";
import { ResumenAnillo } from "../../components/ui/ResumenAnillo";
import { BarraFiltros } from "../../components/ui/BarraFiltros";
import { hace as haceTiempo, fechaHora, normalizar } from "../../utils/tiempo";

const ESTADOS = {
  enrolado: { texto: "Enrolado", color: "accent" },
  pendiente: { texto: "Invitación enviada", color: "yellow" },
  vencido: { texto: "Invitación vencida", color: "yellow" },
  revocado: { texto: "Revocado", color: "red" },
};
const fecha = fechaHora;

// Equipo principal de cada empresa: la plataforma invita por correo al administrador de gestión,
// que lo enrola y luego invita los demás equipos desde su propio panel.
export function PlataformaDispositivos() {
  const [empresas, setEmpresas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState("");
  const [enlace, setEnlace] = useState(null); // { empresa, enlace } cuando el correo no salió
  const [revocando, setRevocando] = useState(null);
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState("todas"); // 'todas' | 'conEquipo' | 'sinEquipo' | 'suspendidas'
  const [abiertas, setAbiertas] = useState(() => new Set());

  const cargar = useCallback(async () => {
    try {
      setEmpresas((await api.get("/plataforma/dispositivos")) ?? []);
      setError("");
    } catch (e) {
      setError(e.message || "No se pudo cargar la lista.");
    } finally {
      setCargando(false);
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const invitar = async (empresa) => {
    setError(""); setAviso(""); setEnlace(null);
    setEnviando(empresa.id);
    try {
      const r = await api.post(`/plataforma/empresas/${empresa.id}/dispositivos/invitacion`, { nombre: "Equipo principal" });
      if (r.correoEnviado) setAviso(`Invitación enviada a ${r.administrador.email}. Vence en 15 minutos.`);
      else setEnlace({ empresa: empresa.nombre, enlace: r.enlace });
      await cargar();
    } catch (e) {
      setError(e.message || "No se pudo enviar la invitación.");
    } finally {
      setEnviando("");
    }
  };

  const revocar = async () => {
    const { empresa, equipo, deshabilitar } = revocando;
    await api.patch(`/plataforma/empresas/${empresa.id}/dispositivos/${equipo.id}/revocar`, {});
    setRevocando(null);
    setAviso(revocando.secundario ? "Equipo revocado." : deshabilitar ? "Equipo principal deshabilitado. Ya puedes invitar otro." : "Invitación cancelada.");
    await cargar();
  };

  const copiar = async () => {
    try { await navigator.clipboard.writeText(enlace.enlace); setAviso("Enlace copiado."); }
    catch { setError("Selecciona y copia el enlace manualmente."); }
  };

  const vivos = empresas.flatMap((e) => e.equipos);
  const enrolados = vivos.filter((q) => q.estado === "enrolado").length;
  const pendientes = vivos.filter((q) => q.estado === "pendiente").length;
  const datos = empresas.map((empresa) => {
    const activa = empresa.estado === "activa";
    const visibles = empresa.equipos.filter((q) => q.estado !== "revocado" && q.estado !== "vencido");
    const principal = visibles.find((q) => q.principal && q.estado === "enrolado");
    const pendiente = visibles.find((q) => q.principal && q.estado === "pendiente");
    const secundarios = visibles.filter((q) => !q.principal);
    const motivo = !activa ? "Empresa suspendida" : !empresa.administrador ? "Sin administrador activo" : "";
    const situacion = !activa ? "suspendida" : principal ? "operativa" : "sinEquipo";
    return { empresa, activa, principal, pendiente, secundarios, motivo, situacion };
  });
  const conPrincipal = datos.filter((d) => d.principal).length;
  const sinEquipo = datos.filter((d) => d.situacion === "sinEquipo").length;
  const suspendidas = datos.filter((d) => d.situacion === "suspendida").length;
  const porcentaje = empresas.length ? Math.round((conPrincipal / empresas.length) * 100) : 0;
  const FILTROS = [
    { id: "todas", etiqueta: "Todas", n: empresas.length, ok: () => true },
    { id: "conEquipo", etiqueta: "Con equipo", n: conPrincipal, ok: (d) => !!d.principal },
    { id: "sinEquipo", etiqueta: "Sin equipo", n: sinEquipo, ok: (d) => d.situacion === "sinEquipo", alerta: true },
    { id: "suspendidas", etiqueta: "Suspendidas", n: suspendidas, ok: (d) => d.situacion === "suspendida" },
  ];
  const termino = normalizar(busqueda);
  const filtroActual = FILTROS.find((f) => f.id === filtro) ?? FILTROS[0];
  const ORDEN = { sinEquipo: 0, suspendida: 1, operativa: 2 };
  const filas = datos
    .filter((d) => filtroActual.ok(d) && (!termino || normalizar(`${d.empresa.nombre} ${d.empresa.administrador?.nombre ?? ""} ${d.empresa.administrador?.email ?? ""}`).includes(termino)))
    .sort((x, y) => ORDEN[x.situacion] - ORDEN[y.situacion] || x.empresa.nombre.localeCompare(y.empresa.nombre));
  const alternar = (id) => setAbiertas((previo) => { const n = new Set(previo); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const card = { background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: 16, marginBottom: 10 };
  const SITUACION = {
    operativa: { texto: "Con equipo", color: "accent" },
    sinEquipo: { texto: "Sin equipo principal", color: "yellow" },
    suspendida: { texto: "Suspendida", color: "red" },
  };

  return (
    <Aparecer className="gc-audited-screen gc-platform">
      <SectionHeader title="Dispositivos" sub="Equipo principal de cada empresa. El administrador de gestión enrola los demás desde su panel." />
      <Aviso mensaje={aviso} />
      {error && <div role="alert" style={{ border: `1px solid ${T.alert}`, background: T.alertGhost, color: T.text, borderRadius: T.radius, padding: "8px 12px", fontSize: 13, marginBottom: 14 }}>{error}</div>}
      {enlace && (
        <div style={{ ...card, borderColor: T.accent }}>
          <div style={{ fontSize: 13, marginBottom: 8 }}>No se pudo enviar el correo a {enlace.empresa}. Entrega este enlace al administrador (vence en 15 minutos):</div>
          <div style={{ fontFamily: FONT.mono, fontSize: 12, wordBreak: "break-all", marginBottom: 10 }}>{enlace.enlace}</div>
          <Btn variant="outline" onClick={copiar}>Copiar enlace</Btn>
        </div>
      )}
      {!cargando && (
        <>
          <ResumenAnillo porcentaje={porcentaje} titulo="Con equipo principal" sub={`${conPrincipal} de ${empresas.length} empresas`}
            alerta={sinEquipo > 0 ? `${sinEquipo} sin equipo principal` : null}
            cifras={[
              { icono: "monitor", valor: enrolados, etiqueta: "Equipos enrolados" },
              pendientes
                ? { icono: "clock", valor: pendientes, etiqueta: "Invitaciones pendientes", tono: "ambar" }
                : { icono: "circle-check", valor: 0, etiqueta: "Sin invitaciones pendientes", tono: "verde" },
            ]} />
          <BarraFiltros busqueda={busqueda} onBusqueda={setBusqueda} placeholder="Buscar empresa o administrador…"
            filtros={FILTROS} filtro={filtro} onFiltro={setFiltro} etiquetaGrupo="Filtrar por situación" />
        </>
      )}
      {cargando ? <Esqueleto filas={3} alto={64} /> : (
        <div className="disp-tabla-marco">
          <table className="disp-tabla">
            <thead>
              <tr><th scope="col">Empresa</th><th scope="col">Situación</th><th scope="col">Administrador</th><th scope="col">Equipo principal</th><th scope="col"><span className="disp-tabla__sr">Acciones</span></th></tr>
            </thead>
            <tbody>
              {filas.length === 0 && (
                <tr><td colSpan={5} className="disp-tabla__vacio">
                  Ninguna empresa coincide con la búsqueda o el filtro.
                  {(busqueda || filtro !== "todas") && <div style={{ marginTop: 10 }}><Btn variant="outline" onClick={() => { setBusqueda(""); setFiltro("todas"); }}>Limpiar filtros</Btn></div>}
                </td></tr>
              )}
              {filas.map(({ empresa, principal, pendiente, secundarios, motivo, situacion }) => {
                const abierta = abiertas.has(empresa.id);
                const sit = SITUACION[situacion];
                return (
                  <Fragment key={empresa.id}>
                    <tr className={`disp-tabla__fila disp-tabla__fila--${situacion}`}>
                      <td>
                        <div className="disp-tabla__empresa"><Icon name="building-2" size={16} color={T.focusText} /><b>{empresa.nombre}</b></div>
                        {secundarios.length > 0 && (
                          <button type="button" className="disp-tabla__mas" aria-expanded={abierta} onClick={() => alternar(empresa.id)}>
                            <Icon name={abierta ? "chevron-down" : "chevron-right"} size={12} />{secundarios.length} {secundarios.length === 1 ? "equipo adicional" : "equipos adicionales"}
                          </button>
                        )}
                      </td>
                      <td><Badge color={sit.color}>{sit.texto}</Badge></td>
                      <td>
                        {empresa.administrador
                          ? <><div className="disp-tabla__nombre">{empresa.administrador.nombre}</div><div className="disp-tabla__sec">{empresa.administrador.email}</div></>
                          : <span className="disp-tabla__alerta"><Icon name="triangle-alert" size={13} color={T.yellow} />Sin administrador activo</span>}
                      </td>
                      <td>
                        {principal
                          ? <><div className="disp-tabla__nombre"><Icon name="monitor" size={14} color={T.focusText} /> {principal.destinatario?.nombre ?? empresa.administrador?.nombre ?? "Equipo principal"}</div>
                              <div className="disp-tabla__sec" title={fecha(principal.ultimo_uso)}>Último uso {haceTiempo(principal.ultimo_uso, "sin uso")}</div></>
                          : pendiente
                            ? <><Badge color="yellow">Invitación enviada</Badge></>
                            : <span className="disp-tabla__sec">Sin equipos registrados</span>}
                      </td>
                      <td className="disp-tabla__acciones">
                        {motivo ? <span className="disp-tabla__sec">{motivo}</span> : (
                          <>
                            {!principal && (
                              <Btn variant="morado" loading={enviando === empresa.id} onClick={() => invitar(empresa)}>
                                {pendiente ? "Reenviar correo" : "Enviar invitación"}
                              </Btn>
                            )}
                            {pendiente && <Btn variant="outline" onClick={() => setRevocando({ empresa, equipo: pendiente })}>Cancelar</Btn>}
                          </>
                        )}
                        {principal && <Btn variant="outline" onClick={() => setRevocando({ empresa, equipo: principal, deshabilitar: true })}>Deshabilitar</Btn>}
                      </td>
                    </tr>
                    {abierta && secundarios.map((q) => (
                      <tr key={q.id} className="disp-tabla__sub">
                        <td colSpan={3}><div className="disp-tabla__empresa" style={{ paddingLeft: 24 }}><Icon name="monitor" size={14} color={T.textMut} />{q.nombre}</div></td>
                        <td>
                          <Badge color={ESTADOS[q.estado].color}>{ESTADOS[q.estado].texto}</Badge>
                          <div className="disp-tabla__sec" title={fecha(q.ultimo_uso)}>{[q.destinatario?.nombre, q.instalacion, q.estado === "enrolado" ? `último uso ${haceTiempo(q.ultimo_uso, "sin uso")}` : null].filter(Boolean).join(" · ")}</div>
                        </td>
                        <td className="disp-tabla__acciones"><Btn variant="rechazar" style={{ minHeight: 30, fontSize: 12 }} onClick={() => setRevocando({ empresa, equipo: q, secundario: true })}>Revocar</Btn></td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {revocando && (
        <Dialogo titulo={revocando.deshabilitar ? "Deshabilitar equipo principal" : revocando.secundario ? "Revocar equipo" : "Cancelar invitación"} variante="rechazar" confirmarLabel={revocando.deshabilitar ? "Deshabilitar" : revocando.secundario ? "Revocar" : "Cancelar invitación"}
          mensaje={revocando.deshabilitar
            ? `«${revocando.equipo.nombre}» de ${revocando.empresa.nombre} dejará de ser válido: sus sesiones se cortan y el administrador no podrá entrar hasta enrolar otro equipo principal.`
            : revocando.secundario
              ? `«${revocando.equipo.nombre}» de ${revocando.empresa.nombre} dejará de ser válido y sus sesiones se cortan. El historial de marcajes se conserva.`
              : `«${revocando.equipo.nombre}» de ${revocando.empresa.nombre} quedará sin efecto y el enlace enviado dejará de funcionar.`}
          onConfirmar={revocar} onCancelar={() => setRevocando(null)} />
      )}
    </Aparecer>
  );
}
