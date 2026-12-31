export function Button({ children, disabled }) {
  return (
    <button type="button" className="btn" disabled={disabled}>
      {children}
    </button>
  );
}
