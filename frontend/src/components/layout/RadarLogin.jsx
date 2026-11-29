import { useId } from "react";
import logo from "../../assets/logo.png";

const RUMBOS = Array.from({ length: 12 }, (_, i) => i * 30);

/** Toda la geometría comparte el centro (300, 300), incluido el emblema. */
export function RadarLogin({ conectando = false }) {
  const barridoId = useId();
  return (
    <figure className={`gc-radar${conectando ? " gc-radar--conectando" : ""}`} aria-label="Geo Constanza">
      <svg className="gc-radar__svg" viewBox="0 0 600 600" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={barridoId} x1="300" y1="300" x2="490" y2="130" gradientUnits="userSpaceOnUse">
            <stop stopColor="currentColor" stopOpacity="0" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0.5" />
          </linearGradient>
        </defs>
        <g className="gc-radar__anillos" fill="none" stroke="currentColor">
          {[180, 220, 260].map(r => <circle key={r} cx="300" cy="300" r={r} />)}
          <path className="gc-radar__cruz" d="M24 300H576M300 40V560" />
          {RUMBOS.map(grados => (
            <g key={grados} transform={`rotate(${grados} 300 300)`}>
              <path d={grados % 90 === 0 ? "M300 26V54" : "M300 32V48"} />
              {grados % 90 !== 0 && <path className="gc-radar__marca" d="M294 36V44M306 36V44" />}
            </g>
          ))}
        </g>
        <g className="gc-radar__barrido">
          <path d="M300 300L430 74.833A260 260 0 0 1 499.172 132.875Z" fill={`url(#${barridoId})`} />
          <path d="M300 300L499.172 132.875" fill="none" stroke="currentColor" strokeOpacity="0.95" />
        </g>
        <image className="gc-radar__emblema" href={logo} x="120" y="120" width="360" height="360" preserveAspectRatio="xMidYMid meet" />
        <g className="gc-radar__coordenadas" textAnchor="middle" fill="currentColor">
          <text x="300" y="18">33°27′ S</text>
          <text x="300" y="594">70°40′ O</text>
        </g>
      </svg>
      <figcaption className="gc-radar__nombre">Geo Constanza</figcaption>
    </figure>
  );
}
