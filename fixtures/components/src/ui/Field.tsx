export function Field({ label }: { label: string }) {
  return (
    <label className="field-row">
      <span className="field-label">{label}</span>
      <input />
    </label>
  );
}
