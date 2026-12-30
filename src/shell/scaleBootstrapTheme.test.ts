import { describe, expect, it } from 'vitest';
import {
  isColorProp,
  RADIUS_STEPS,
  setsAnyCorner,
  setsColor,
  setsOpacity,
  setsRadius,
  themeColorClass,
  themeRadiusClass,
} from './scaleBootstrapTheme.ts';

describe('isColorProp', () => {
  it('is the three properties Bootstrap names colours for', () => {
    expect(isColorProp('color')).toBe(true);
    expect(isColorProp('background-color')).toBe(true);
    expect(isColorProp('border-color')).toBe(true);
    expect(isColorProp('border-width')).toBe(false);
    expect(isColorProp('')).toBe(false);
    // Names on every plain object are no property.
    expect(isColorProp('toString')).toBe(false);
    expect(isColorProp('constructor')).toBe(false);
  });
});

describe('themeColorClass', () => {
  it('names a theme colour, as rgb or hex', () => {
    expect(themeColorClass('color', 'rgb(13, 110, 253)')).toBe('text-primary');
    expect(themeColorClass('background-color', '#198754')).toBe('bg-success');
    expect(themeColorClass('color', 'rgb(255, 255, 255)')).toBe('text-white');
  });

  it('is null for a colour that is not in the theme, or is not a colour', () => {
    expect(themeColorClass('color', 'rgb(1, 2, 3)')).toBeNull();
    expect(themeColorClass('color', '')).toBeNull();
    expect(themeColorClass('color', 'var(--brand)')).toBeNull();
    expect(themeColorClass('background-color', 'not a colour')).toBeNull();
  });

  it('calls a fully transparent background bg-transparent, and a transparent text colour nothing', () => {
    expect(themeColorClass('background-color', 'rgba(0, 0, 0, 0)')).toBe('bg-transparent');
    expect(themeColorClass('color', 'rgba(0, 0, 0, 0)')).toBeNull();
  });

  it("adds the opacity class when the alpha is one of Bootstrap's steps", () => {
    expect(themeColorClass('background-color', 'rgba(13, 110, 253, 0.5)')).toBe('bg-primary bg-opacity-50');
    expect(themeColorClass('background-color', 'rgba(13, 110, 253, 0.1)')).toBe('bg-primary bg-opacity-10');
    expect(themeColorClass('color', 'rgba(220, 53, 69, 0.75)')).toBe('text-danger text-opacity-75');
  });

  it('leaves any other alpha to raw CSS, and a step the property has no class for', () => {
    expect(themeColorClass('background-color', 'rgba(13, 110, 253, 0.33)')).toBeNull();
    // `bg-opacity-10` exists, `text-opacity-10` does not.
    expect(themeColorClass('color', 'rgba(13, 110, 253, 0.1)')).toBeNull();
  });

  it('does not name a not-quite theme colour with alpha either', () => {
    expect(themeColorClass('background-color', 'rgba(1, 2, 3, 0.5)')).toBeNull();
  });
});

describe('setsColor and setsOpacity', () => {
  it('knows the classes that set a colour, and not those that share the prefix', () => {
    expect(setsColor('color', 'text-primary')).toBe(true);
    expect(setsColor('color', 'text-body-secondary')).toBe(true);
    expect(setsColor('color', 'text-danger-emphasis')).toBe(true);
    expect(setsColor('background-color', 'bg-warning-subtle')).toBe(true);
    expect(setsColor('background-color', 'bg-transparent')).toBe(true);
    expect(setsColor('color', 'text-center')).toBe(false);
    expect(setsColor('color', 'text-truncate')).toBe(false);
    expect(setsColor('background-color', 'bg-opacity-50')).toBe(false);
    expect(setsColor('color', 'bg-primary')).toBe(false);
    expect(setsColor('color', 'text-')).toBe(false);
    expect(setsColor('color', '')).toBe(false);
  });

  it('keeps the two properties apart: a text class never sets the background', () => {
    expect(setsColor('background-color', 'text-primary')).toBe(false);
    expect(setsColor('background-color', 'bg-body')).toBe(true);
    expect(setsColor('color', 'bg-body')).toBe(false);
  });

  it('knows the opacity steps that go with each property', () => {
    expect(setsOpacity('background-color', 'bg-opacity-10')).toBe(true);
    expect(setsOpacity('color', 'text-opacity-10')).toBe(false);
    expect(setsOpacity('color', 'text-opacity-75')).toBe(true);
    expect(setsOpacity('color', 'bg-opacity-75')).toBe(false);
    expect(setsOpacity('color', 'text-opacity-100')).toBe(false);
  });
});

describe('themeRadiusClass', () => {
  it('names each of the steps, rounded being the 6px one', () => {
    expect(themeRadiusClass('0px')).toBe('rounded-0');
    expect(themeRadiusClass('0')).toBe('rounded-0');
    expect(themeRadiusClass('4px')).toBe('rounded-1');
    expect(themeRadiusClass('6px')).toBe('rounded');
    expect(themeRadiusClass('8px')).toBe('rounded-3');
    expect(themeRadiusClass('16px')).toBe('rounded-4');
    expect(themeRadiusClass('32px')).toBe('rounded-5');
  });

  it("calls 50% a circle and anything pill sized, including a browser's huge value, a pill", () => {
    expect(themeRadiusClass('50%')).toBe('rounded-circle');
    expect(themeRadiusClass(' 50% ')).toBe('rounded-circle');
    expect(themeRadiusClass('800px')).toBe('rounded-pill');
    expect(themeRadiusClass('3.35544e+07px')).toBe('rounded-pill');
    expect(themeRadiusClass('799px')).toBeNull();
  });

  it('is null between steps, for other units, and for nothing', () => {
    expect(themeRadiusClass('5px')).toBeNull();
    expect(themeRadiusClass('1rem')).toBeNull();
    expect(themeRadiusClass('25%')).toBeNull();
    expect(themeRadiusClass('')).toBeNull();
    expect(themeRadiusClass('-6px')).toBeNull();
  });

  it('has a step for each class it can name, ending with the pill', () => {
    expect(RADIUS_STEPS).toEqual([0, 4, 6, 8, 16, 32, 800]);
  });
});

describe('setsAnyCorner', () => {
  it('is the classes that round all four corners or some of them', () => {
    for (const cls of [
      'rounded',
      'rounded-3',
      'rounded-top',
      'rounded-end-0',
      'rounded-bottom-circle',
      'rounded-start-pill',
    ]) {
      expect(setsAnyCorner(cls), cls).toBe(true);
    }
    for (const cls of ['rounded-top-6', 'rounded-left', 'border-rounded', '']) {
      expect(setsAnyCorner(cls), cls).toBe(false);
    }
  });
});

describe('setsRadius', () => {
  it('is the classes that set all four corners', () => {
    for (const cls of ['rounded', 'rounded-0', 'rounded-5', 'rounded-circle', 'rounded-pill']) {
      expect(setsRadius(cls), cls).toBe(true);
    }
  });

  it('is not the ones that set some corners or are another thing', () => {
    for (const cls of [
      'rounded-top',
      'rounded-end',
      'rounded-6',
      'rounded-',
      'roundedx',
      'xrounded',
      'border-rounded',
      '',
    ]) {
      expect(setsRadius(cls), cls).toBe(false);
    }
  });
});
