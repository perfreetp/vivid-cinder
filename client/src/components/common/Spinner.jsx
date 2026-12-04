export default function Spinner({ label, fullPage }) {
  return (
    <div className={`spinner-wrap${fullPage ? ' spinner-fullpage' : ''}`}>
      <div className="spinner" aria-hidden="true" />
      {label && <p className="spinner-label">{label}</p>}
    </div>
  );
}
