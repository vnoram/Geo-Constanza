import "../../components/ui/Grupo9Visual.css";
import { FondoAbismo } from "../../components/layout/FondoAbismo";
import { RadarLogin } from "../../components/layout/RadarLogin";
import { Aparecer } from "../../components/ui/Aparecer";
import { useEffect, useState } from "react";
import { T, FONT } from "../../theme/theme";
import { Input } from "../../components/ui/Input";
import { Btn } from "../../components/ui/Btn";
import { Icon } from "../../components/ui/Icon";
import { DemoPanel } from "../../components/auth/DemoPanel";
import { TwoFactorStep } from "../../components/auth/TwoFactorStep";
import { useLoginForm } from "../../hooks/useLoginForm";

// Credenciales de demostración: solo en desarrollo o si se pide explícitamente al compilar.
const MOSTRAR_DEMO = import.meta.env.DEV || import.meta.env.VITE_MOSTRAR_DEMO === "true";

// Guía del enrolamiento: se muestra cuando el login llega desde el enlace de invitación.
function PasosEnrolamiento() {
  const pasos = [
    { icono: "circle-check", titulo: "Enlace confirmado", detalle: "Tu invitación es válida.", hecho: true },
    { icono: "key-round", titulo: "Inicia sesión", detalle: "Con la cuenta a la que se invitó este equipo." },
    { icono: "monitor", titulo: "Equipo registrado", detalle: "Este navegador quedará como equipo corporativo." },
  ];
  return (
    <div style={{ border: `1px solid ${T.border}`, borderRadius: T.radius, background: T.bgCard, padding: "12px 14px", marginBottom: 18 }}>
      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}>
        {pasos.map((p, i) => (
          <li key={p.titulo} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
            <span aria-hidden="true" style={{
              flex: "none", width: 28, height: 28, borderRadius: "50%", display: "grid", placeItems: "center",
              border: `1px solid ${p.hecho ? T.accent : T.border}`, background: p.hecho ? T.accentGhost : "transparent",
            }}><Icon name={p.icono} size={15} color={p.hecho ? T.accent : T.focusText} /></span>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{i + 1}. {p.titulo}</div>
              <div style={{ fontSize: 12, color: T.textSec }}>{p.detalle}</div>
            </div>
          </li>
        ))}
      </ol>
      <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 12, paddingTop: 10, borderTop: `1px solid ${T.border}`, fontSize: 11, color: T.textMut }}>
        <Icon name="clock" size={13} /> El enlace vence a los 15 minutos y se usa una sola vez.
      </div>
    </div>
  );
}

// Mensaje de conexión: el servidor en la nube puede tardar en despertar tras un rato sin uso.
function EstadoConexion() {
  const [lento, setLento] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLento(true), 6000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div role="status" aria-live="polite" className="login__conexion">
      <span className="login__conexion-punto" aria-hidden="true" />
      <span>{lento ? "El servidor está despertando, puede tardar unos segundos…" : "Conectando con el servidor…"}</span>
    </div>
  );
}

export function LoginScreen({ onLogin, onForgot, invitacion, onCancelarInvitacion }) {
  const [showDemo, setShowDemo] = useState(false);

  const {
    rut, pass, setPass, error, loading,
    step, code2fa, setCode2fa,
    locked, lockLabel,
    formatRut, handleLogin, handle2FA, resetTo2FA,
    email2FA, resendAt, resends, handleResend,
  } = useLoginForm({ onLogin, invitacion });
  const enrolando = !!invitacion;

  return (
    <Aparecer className="login login--abismo g9-visual">
      <FondoAbismo variante="login" />
      <div className="login__layout">
      <aside className="login__brand">
        <RadarLogin conectando={loading} />
      </aside>

      <main className="login__panel">
        <div className="login__form">
          <div className="login__head">
            <div className="login__head-text">
              <div>
                <h1 className="login__title" style={{ fontWeight: 600, color: T.text, letterSpacing: "-0.01em", fontFamily: FONT.ui }}>
                  {step === "login" ? (enrolando ? "Enrolar equipo" : "Iniciar sesión") : "Verificación de seguridad"}
                </h1>
                <p className="login__sub" style={{ color: T.textSec }}>
                  {step === "login" ? (enrolando ? "Registra este equipo como corporativo" : "Ingresa con tu RUT") : (enrolando ? "Un último paso para enrolar el equipo" : "Segundo paso de autenticación")}
                </p>
              </div>
            </div>
          </div>

          {step === "login" && (
            <div className="login__fields">
              {enrolando && <PasosEnrolamiento />}
              <Input label="RUT" icon="id-card" mono value={rut} onChange={formatRut} placeholder="12345678-9" maxLength={12} />
              <Input label="Contraseña" type="password" icon="key-round" value={pass} onChange={setPass} placeholder="••••••••" />

              {error && (
                <div role="alert" style={{
                  display: "flex", gap: 10, alignItems: "flex-start",
                  background: T.alertGhost, border: `1px solid ${T.alert}`,
                  borderRadius: T.radius, padding: "10px 12px", marginBottom: 16,
                  fontSize: 13, color: T.text,
                }}>
                  <Icon name="circle-alert" size={17} color={T.alert} style={{ marginTop: 1 }} />
                  <div>
                    {error}
                    {locked && (
                      <div style={{ marginTop: 4, fontFamily: FONT.mono, fontSize: 12, color: T.textSec }}>
                        Desbloqueo en: {lockLabel}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <Btn onClick={handleLogin} loading={loading} disabled={locked} full>
                {locked ? `Bloqueado (${lockLabel})` : enrolando ? "Iniciar sesión y enrolar equipo" : "Iniciar sesión"}
              </Btn>

              {loading && <EstadoConexion />}

              {onForgot && !enrolando && (
                <div style={{ marginTop: 14, textAlign: "center" }}>
                  <button onClick={onForgot} className="login__demo-toggle">
                    <Icon name="key-round" size={14} />
                    ¿Olvidaste tu contraseña?
                  </button>
                </div>
              )}

              {invitacion && <Btn variant="outline" onClick={onCancelarInvitacion} disabled={loading} full style={{ marginTop: 10 }}>Cancelar enrolamiento</Btn>}

              {MOSTRAR_DEMO && !enrolando && (
              <div style={{ marginTop: 18 }}>
                <button
                  onClick={() => setShowDemo(v => !v)}
                  aria-expanded={showDemo}
                  className="login__demo-toggle"
                >
                  <Icon name={showDemo ? "chevron-down" : "chevron-right"} size={14} />
                  Credenciales de demostración
                </button>
              </div>
              )}

              {MOSTRAR_DEMO && !enrolando && showDemo && (
                <DemoPanel onSelect={(rut, pwd) => { formatRut(rut); setPass(pwd); }} />
              )}
            </div>
          )}

          {step === "2fa" && (
            <TwoFactorStep
              code2fa={code2fa}
              setCode2fa={setCode2fa}
              error={error}
              loading={loading}
              onVerify={handle2FA}
              onBack={resetTo2FA}
              email2FA={email2FA}
              resendAt={resendAt}
              resends={resends}
              onResend={handleResend}
            />
          )}

          <div className="login__footer">Geo Constanza v1.1 · Noviembre 2026</div>
        </div>
      </main>
      </div>
    </Aparecer>
  );
}
