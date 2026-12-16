// What Bootstrap 5.3's `_variables.scss` sets of the things the canvas names classes for, written as Sass text so a
// project that changes `$spacer` or `$font-size-base` changes what is built on it, as it does in Bootstrap.

export const DEFAULT_VARIABLES: Record<string, string> = {
  white: '#fff',
  'gray-100': '#f8f9fa',
  'gray-200': '#e9ecef',
  'gray-300': '#dee2e6',
  'gray-400': '#ced4da',
  'gray-500': '#adb5bd',
  'gray-600': '#6c757d',
  'gray-700': '#495057',
  'gray-800': '#343a40',
  'gray-900': '#212529',
  black: '#000',
  blue: '#0d6efd',
  indigo: '#6610f2',
  purple: '#6f42c1',
  pink: '#d63384',
  red: '#dc3545',
  orange: '#fd7e14',
  yellow: '#ffc107',
  green: '#198754',
  teal: '#20c997',
  cyan: '#0dcaf0',
  primary: '$blue',
  secondary: '$gray-600',
  success: '$green',
  info: '$cyan',
  warning: '$yellow',
  danger: '$red',
  light: '$gray-100',
  dark: '$gray-900',
  spacer: '1rem',
  'font-size-base': '1rem',
  'h1-font-size': '$font-size-base * 2.5',
  'h2-font-size': '$font-size-base * 2',
  'h3-font-size': '$font-size-base * 1.75',
  'h4-font-size': '$font-size-base * 1.5',
  'h5-font-size': '$font-size-base * 1.25',
  'h6-font-size': '$font-size-base',
  'border-radius': '.375rem',
  'border-radius-sm': '.25rem',
  'border-radius-lg': '.5rem',
  'border-radius-xl': '1rem',
  'border-radius-xxl': '2rem',
  'border-radius-pill': '50rem',
};

/** The maps the utilities are made from, before a project merges into them or replaces them. */
export const DEFAULT_MAPS: Record<string, string> = {
  spacers: '(0: 0, 1: $spacer * .25, 2: $spacer * .5, 3: $spacer, 4: $spacer * 1.5, 5: $spacer * 3)',
  'font-sizes':
    '(1: $h1-font-size, 2: $h2-font-size, 3: $h3-font-size, 4: $h4-font-size, 5: $h5-font-size, 6: $h6-font-size)',
  'theme-colors':
    '("primary": $primary, "secondary": $secondary, "success": $success, "info": $info, "warning": $warning, "danger": $danger, "light": $light, "dark": $dark)',
};
