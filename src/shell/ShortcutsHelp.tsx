import { SHORTCUT_GROUPS, type Shortcut } from '../shared/input.ts';
import './ShortcutsHelp.css';

function Group({ title, shortcuts }: { title: string; shortcuts: Shortcut[] }) {
  return (
    <section className="help-group" aria-label={title}>
      <h3>{title}</h3>
      <dl>
        {shortcuts.map((s) => (
          <div key={s.keys + s.label}>
            <dt>{s.label}</dt>
            <dd>
              <kbd>{s.keys}</kbd>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The `?` overlay listing every canvas shortcut, by what it's for. */
export function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  return (
    <div className="help-backdrop" onPointerDown={onClose}>
      <div className="help" role="dialog" aria-label="Keyboard shortcuts" onPointerDown={(e) => e.stopPropagation()}>
        <h2>Shortcuts</h2>
        <div className="help-groups">
          {SHORTCUT_GROUPS.map((g) => (
            <Group key={g.title} {...g} />
          ))}
        </div>
      </div>
    </div>
  );
}
