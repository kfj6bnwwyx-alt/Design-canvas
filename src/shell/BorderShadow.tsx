import { shadowMenu, sidesDiffer, styleForWidth } from './borderShadow.ts';
import { fieldName } from './fieldName.ts';
import { NumberField } from './NumberField.tsx';
import { ColorControl, ColorField } from './StyleFields.tsx';
import type { GroupProps } from './StyleGroups.tsx';
import { firstLayer, type LayerField, type NamedShadow, withLayerField } from './shadows.ts';
import { TokenHint } from './TokenHint.tsx';

/** A border's width and colour, all four sides at once; sides that differ say so and are left until a value is set. */
export function BorderGroup(props: GroupProps) {
  const { el, changed, onChange, warn, step, sizes } = props;
  const width = el.styles['border-width'];
  const setWidth = (css: string) => {
    onChange('border-width', css);
    const style = styleForWidth(el.styles['border-style'], css, changed.has('border-style'));
    if (style) onChange('border-style', style);
  };
  return (
    <div className="group">
      <h3>Border</h3>
      <div className="border-row">
        <NumberField
          label="W"
          title={`border-width: all four sides${sidesDiffer(width) ? ` (${width})` : ''}`}
          name={fieldName('border-width')}
          value={width}
          mixed={sidesDiffer(width)}
          onChange={setWidth}
          step={step('border-width')}
          changed={changed.has('border-width') || changed.has('border-style')}
          warn={warn('border-width')}
          token={el.tokens?.['border-width']}
          choices={sizes}
          prop="border-width"
        />
        <ColorField {...props} prop="border-color" label="Colour" />
      </div>
      <TokenHint group={props} props={['border-width', 'border-color']} />
    </div>
  );
}

interface ShadowProps extends GroupProps {
  /** The framework's named shadows; none for a project with no such scale. */
  shadows?: readonly NamedShadow[];
}

const PARTS: [LayerField, string, string][] = [
  ['x', 'X', 'Shadow offset X'],
  ['y', 'Y', 'Shadow offset Y'],
  ['blur', 'Blur', 'Shadow blur'],
  ['spread', 'Sp', 'Shadow spread'],
];

const moved = (value: number, steps: number) => value + steps;
const widened = (value: number, steps: number) => Math.max(0, value + steps);

/** The first layer's offset, blur, spread and colour, for a shadow with no name; the other layers stay. */
function LayerFields({ el, changed, onChange, warn, colors }: GroupProps) {
  const value = el.styles['box-shadow'];
  const layer = firstLayer(value);
  const set = (field: LayerField, to: string) => onChange('box-shadow', withLayerField(value, field, to), field);
  return (
    <>
      <div className="row four spaced">
        {PARTS.map(([field, short, name]) => (
          <NumberField
            key={field}
            label={short}
            title={name}
            name={name}
            value={layer[field]}
            onChange={(css) => set(field, css)}
            step={field === 'blur' ? widened : moved}
            changed={changed.has('box-shadow')}
          />
        ))}
      </div>
      <div className="stack">
        <ColorControl
          prop="box-shadow"
          label="Colour"
          value={layer.color}
          changed={changed.has('box-shadow')}
          warning={warn('box-shadow')}
          colors={colors}
          onValue={(css) => set('color', css)}
        />
      </div>
    </>
  );
}

/** A shadow: a named one from the framework, or a custom one's first layer. */
export function ShadowGroup({ shadows, ...props }: ShadowProps) {
  const { el, changed, onChange, warn } = props;
  const value = el.styles['box-shadow'];
  const token = el.tokens?.['box-shadow'];
  const menu = shadowMenu(value, shadows, token);
  const warning = warn('box-shadow');
  // With no scale, the parts are how one is made at all.
  const parts = menu.custom || (!shadows && !token);
  return (
    <div className="group">
      <h3>Shadow</h3>
      <div className="stack">
        <label
          className={`field labelled${changed.has('box-shadow') ? ' is-changed' : ''}${warning ? ' is-off-scale' : ''}`}
          title={[`box-shadow: ${value}`, warning].filter(Boolean).join('\n')}
        >
          <span>Shadow</span>
          <select value={menu.value} onChange={(e) => onChange('box-shadow', e.target.value)}>
            {menu.options.map((o) => (
              <option key={o.css} value={o.css}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {parts && <LayerFields {...props} />}
      {parts && menu.more > 0 && (
        <p className="shadow-more">{menu.more === 1 ? '1 more layer is kept' : `${menu.more} more layers are kept`}</p>
      )}
    </div>
  );
}
