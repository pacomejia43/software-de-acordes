export function Brand({ small = false }: { small?: boolean }) {
  return (
    <div className={`brand ${small ? "brand-small" : ""}`}>
      <img src="/app-mark.svg" alt="" />
      <span>
        mis<span className="brand-accent">acordes</span>
        <small>ESCUCHA. ENCUENTRA. TOCA.</small>
      </span>
    </div>
  );
}
