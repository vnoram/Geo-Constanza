/** Indicador de carga tipo radar/sonar: barrido giratorio y ondas que se expanden. Hereda el color del texto. */
export function RadarCarga({ size = 22 }) {
  return (
    <span className="gc-radar" role="status" aria-label="Cargando" style={{ width: size, height: size }}>
      <span className="gc-radar__onda" />
      <span className="gc-radar__onda gc-radar__onda--2" />
    </span>
  );
}
