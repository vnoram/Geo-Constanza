import { T } from "../../theme/theme";
import { Icon } from "./Icon";

const CIRCUNFERENCIA = 2 * Math.PI * 38;

/**
 * Encabezado de resumen de una pantalla de gestión: anillo con un porcentaje y cifras con ícono.
 *  - alerta: texto ámbar bajo el anillo (lo que requiere acción); se omite si no hay nada pendiente.
 *  - cifras: [{ icono, valor, etiqueta, tono: "teal"|"morado"|"ambar"|"verde", onClick? }]
 *    Con onClick la cifra es un botón (suele activar un filtro); `tono: "ambar"` la destaca como alerta.
 */
export function ResumenAnillo({ porcentaje, titulo, sub, alerta, cifras }) {
  return (
    <div className="gc-resumen">
      <div className="gc-resumen-anillo">
        <svg viewBox="0 0 96 96" width="96" height="96" role="img" aria-label={`${titulo}: ${porcentaje}%`}>
          <circle cx="48" cy="48" r="38" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="9" />
          <circle cx="48" cy="48" r="38" fill="none" stroke="#50e6cd" strokeWidth="9" strokeLinecap="round"
            strokeDasharray={`${(porcentaje / 100) * CIRCUNFERENCIA} ${CIRCUNFERENCIA}`} transform="rotate(-90 48 48)" />
          <text x="48" y="54" textAnchor="middle" fill="#e6f2ee" fontSize="20" fontWeight="600" fontFamily="ui-monospace, monospace">{porcentaje}%</text>
        </svg>
        <div>
          <div className="gc-resumen-anillo__titulo">{titulo}</div>
          <div className="gc-resumen-anillo__sub">{sub}</div>
          {alerta && <div className="gc-resumen-anillo__alerta"><Icon name="triangle-alert" size={13} color={T.yellow} />{alerta}</div>}
        </div>
      </div>
      <div className="gc-cifras">
        {cifras.map((c) => {
          const contenido = (
            <>
              <span className={`gc-cifra__icono gc-cifra__icono--${c.tono ?? "teal"}`}><Icon name={c.icono} size={16} /></span>
              <span><b>{c.valor}</b><small>{c.etiqueta}</small></span>
            </>
          );
          const clase = `gc-cifra${c.tono === "ambar" ? " gc-cifra--ambar" : ""}`;
          return c.onClick
            ? <button key={c.etiqueta} type="button" className={clase} onClick={c.onClick}>{contenido}</button>
            : <div key={c.etiqueta} className={clase}>{contenido}</div>;
        })}
      </div>
    </div>
  );
}
