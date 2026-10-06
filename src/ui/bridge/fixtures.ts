import { hexToRgba } from '../../core/color';
import { detectLayers } from '../../core/layers';
import type { Finding } from '../../shared/findings';
import {
  INVENTORY_FORMAT,
  INVENTORY_SCHEMA_VERSION,
  type InvCollection,
  type Inventory,
  type InvVariable,
  type RGBA,
} from '../../shared/inventory/schema';
import type { LibraryInfo, RegistryScanResult } from '../../shared/messages';

// Fictional design system used only by the browser mock (pnpm dev:ui).

const rgba = (hex: string): RGBA => hexToRgba(hex) ?? [0, 0, 0, 1];

const PRIMITIVES: Record<string, string> = {
  'blue/500': '#1A73E8',
  'blue/600': '#1557B0',
  'green/500': '#1E8E3E',
  'red/500': '#D93025',
  'gray/0': '#FFFFFF',
  'gray/100': '#F1F3F4',
  'gray/700': '#5F6368',
  'gray/900': '#202124',
};

const SEMANTIC: Record<string, [string, string, string[]]> = {
  'bg/surface': ['gray/0', 'gray/900', ['FRAME_FILL', 'SHAPE_FILL']],
  'bg/subtle': ['gray/100', 'gray/700', ['FRAME_FILL', 'SHAPE_FILL']],
  'bg/brand': ['blue/500', 'blue/600', ['FRAME_FILL', 'SHAPE_FILL']],
  'text/primary': ['gray/900', 'gray/0', ['TEXT_FILL']],
  'text/secondary': ['gray/700', 'gray/100', ['TEXT_FILL']],
  'text/inverse': ['gray/0', 'gray/900', ['TEXT_FILL']],
  'border/default': ['gray/100', 'gray/700', ['STROKE_COLOR']],
  'border/danger': ['red/500', 'red/500', ['STROKE_COLOR']],
  'status/success': ['green/500', 'green/500', ['ALL_FILLS']],
};

export function demoInventory(overrides: Partial<Inventory> = {}): Inventory {
  const primitives: InvCollection = {
    key: 'col-primitives',
    name: 'Primitives',
    modes: [{ id: 'p1', name: 'Value' }],
    defaultModeId: 'p1',
    hidden: true,
    layer: 'unknown',
    layerSource: 'detected',
  };
  const semantic: InvCollection = {
    key: 'col-semantic',
    name: 'Semantic',
    modes: [
      { id: 's-light', name: 'Light' },
      { id: 's-dark', name: 'Dark' },
    ],
    defaultModeId: 's-light',
    hidden: false,
    layer: 'unknown',
    layerSource: 'detected',
  };
  const variables: InvVariable[] = [
    ...Object.entries(PRIMITIVES).map(([name, hex]) => ({
      key: `var-${name}`,
      name,
      collectionKey: primitives.key,
      type: 'COLOR' as const,
      scopes: ['ALL_SCOPES' as const],
      hidden: true,
      published: false,
      values: { p1: { kind: 'color' as const, rgba: rgba(hex) } },
    })),
    ...Object.entries(SEMANTIC).map(([name, [light, dark, scopes]]) => ({
      key: `var-${name}`,
      name,
      collectionKey: semantic.key,
      type: 'COLOR' as const,
      scopes: scopes as InvVariable['scopes'],
      hidden: false,
      published: true,
      values: {
        's-light': { kind: 'alias' as const, targetKey: `var-${light}`, targetName: light, resolved: { kind: 'color' as const, rgba: rgba(PRIMITIVES[light]!) } },
        's-dark': { kind: 'alias' as const, targetKey: `var-${dark}`, targetName: dark, resolved: { kind: 'color' as const, rgba: rgba(PRIMITIVES[dark]!) } },
      },
    })),
  ];
  const collections = [primitives, semantic];
  const layers = detectLayers(collections, variables);
  for (const c of collections) c.layer = layers[c.key] ?? 'unknown';

  return {
    format: INVENTORY_FORMAT,
    schemaVersion: INVENTORY_SCHEMA_VERSION,
    id: 'demo-ds',
    name: 'Demo DS',
    revision: 1,
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    origin: 'registry',
    source: { fileName: 'Demo DS – Library', signature: 'demo', pluginVersion: '0.1.0' },
    coverage: { variables: true, styles: true, components: true },
    includesUnpublished: false,
    collections,
    variables,
    styles: [
      { key: 'style-h1', name: 'Heading/H1', type: 'TEXT', published: true },
      { key: 'style-body', name: 'Body/Regular', type: 'TEXT', published: true },
      { key: 'style-shadow', name: 'Elevation/1', type: 'EFFECT', published: true },
    ],
    components: [
      { key: 'cmp-button', name: 'Button', kind: 'COMPONENT_SET', published: true },
      { key: 'cmp-button-primary', name: 'Type=Primary', kind: 'COMPONENT', published: true, setKey: 'cmp-button', variant: { Type: 'Primary' } },
      { key: 'cmp-button-secondary', name: 'Type=Secondary', kind: 'COMPONENT', published: true, setKey: 'cmp-button', variant: { Type: 'Secondary' } },
      { key: 'cmp-logo', name: 'Logo Demo', kind: 'COMPONENT_SET', published: true },
      ...LOGO_VARIANTS.map(([key, style, aspect]) => ({
        key,
        name: `Estilo=${style}`,
        kind: 'COMPONENT' as const,
        published: true,
        setKey: 'cmp-logo',
        variant: { Estilo: style },
        brand: { aspect, paths: [], images: [] },
      })),
      { key: 'cmp-logo-partner', name: 'Logo Aliado', kind: 'COMPONENT', published: true, brand: { aspect: 2, paths: [], images: [] } },
    ],
    ...overrides,
  };
}

const LOGO_VARIANTS: [string, string, number][] = [
  ['cmp-logo-h', 'Horizontal', 3.6],
  ['cmp-logo-v', 'Vertical', 1.2],
  ['cmp-logo-iso', 'Isotipo', 1],
];

export function demoScan(): RegistryScanResult {
  const draft = demoInventory({ id: 'demo-scan', name: 'Mock file', revision: 1 });
  return {
    draft,
    stats: {
      collections: draft.collections.length,
      variables: { total: draft.variables.length, hidden: draft.variables.filter((v) => v.hidden).length },
      styles: { total: draft.styles.length, unpublished: 0, changed: 1 },
      components: { sets: 2, variants: 5, standalone: 1, unpublished: 0, changed: 0 },
      logos: 4,
    },
    warnings: [{ key: 'registry.warn.unpublishedChanges', params: { count: 1 } }],
  };
}

export const DEMO_LIBRARIES: LibraryInfo[] = [
  { libraryName: 'Demo DS – Library', collections: [{ key: 'col-semantic', name: 'Semantic' }] },
  { libraryName: 'Other Brand Tokens', collections: [{ key: 'col-other', name: 'Tokens' }, { key: 'col-other-2', name: 'Spacing' }] },
];

const RAW_COLORS = ['#1A73E8', '#1A74E9', '#FFFFFF', '#202124', '#5F6368', '#E8EAED', '#FF00AA', '#D93025'];

const node = (i: number, name: string, type = 'FRAME') => ({ id: `node-${i}`, name: `${name} ${i + 1}`, type, pageId: 'page-1', pageName: 'Checkout' });

function colorFinding(i: number): Finding {
  const hex = RAW_COLORS[i % RAW_COLORS.length]!;
  const field = i % 3 === 0 ? 'strokes' : 'fills';
  const exact = hex === '#1A73E8' || hex === '#FFFFFF' || hex === '#202124';
  const near = hex === '#1A74E9' || hex === '#5F6368';
  return {
    id: `color/raw|node-${i}|${field}:0::`,
    ruleId: 'color/raw',
    category: 'color',
    severity: 'error',
    node: node(i, field === 'fills' ? 'Card' : 'Divider'),
    property: { field, index: 0 },
    current: { kind: 'color', hex, opacity: 1 },
    suggestion:
      exact || near
        ? {
            match: exact ? 'exact' : 'nearest',
            target: { kind: 'variable', key: 'var-bg/brand', name: hex === '#FFFFFF' ? 'bg/surface' : hex === '#202124' ? 'text/primary' : 'bg/brand', collectionName: 'Semantic', modeName: 'Light' },
            value: { kind: 'color', hex: hex === '#1A74E9' ? '#1A73E8' : hex, opacity: 1 },
            options:
              hex === '#FFFFFF'
                ? [
                    { kind: 'variable', key: 'var-bg/surface', name: 'bg/surface' },
                    { kind: 'variable', key: 'var-text/inverse', name: 'text/inverse' },
                  ]
                : undefined,
            distance: exact ? 0 : 0.004,
            alternatives: hex === '#FFFFFF' ? 1 : 0,
          }
        : undefined,
    message: { key: `finding.color/raw.${field}`, params: { hex } },
  };
}

/** Other rules, one template each, cycled to fill the list. */
const OTHERS: ((i: number) => Finding)[] = [
  (i) => ({
    id: `spacing/raw|node-${i}|paddingLeft:::`, ruleId: 'spacing/raw', category: 'spacing', severity: 'error',
    node: node(i, 'Stack'), property: { field: 'paddingLeft' }, current: { kind: 'number', value: 14 },
    suggestion: { match: 'nearest', target: { kind: 'variable', key: 'sp', name: 'Padding/md', collectionName: 'Spacing' }, value: { kind: 'number', value: 16 }, distance: 2, alternatives: 0 },
    message: { key: 'finding.spacing/raw', params: { field: 't:field.paddingLeft', value: 14 } },
  }),
  (i) => ({
    id: `radius/raw|node-${i}|cornerRadius:::`, ruleId: 'radius/raw', category: 'shape', severity: 'error',
    node: node(i, 'Button', 'INSTANCE'), property: { field: 'cornerRadius' }, current: { kind: 'number', value: 12 },
    message: { key: 'finding.radius/raw', params: { field: 't:field.cornerRadius', value: 12 } },
  }),
  (i) => ({
    id: `component/override|node-${i}|overrides:::`, ruleId: 'component/override', category: 'components', severity: 'warning',
    node: node(i, 'Button', 'INSTANCE'), property: { field: 'overrides', groups: ['radius', 'fill'] }, current: { kind: 'component', key: 'cmp-button-primary', name: 'Button · Type=Primary, Size=md, State=Default, Icon=Leading' },
    message: { key: 'finding.component/override.root', params: { component: 'Button · Type=Primary, Size=md, State=Default, Icon=Leading', groups: 't:group.radius,group.fill' } },
  }),
  (i) => ({
    id: `typography/raw|node-${i}|textStyleId:::`, ruleId: 'typography/raw', category: 'typography', severity: 'error',
    node: node(i, 'Title', 'TEXT'), property: { field: 'textStyleId' }, current: { kind: 'text', value: 'Inter Bold · 22/28' },
    suggestion: { match: 'nearest', target: { kind: 'style', key: 'style-h1', name: 'Heading/H1' }, value: { kind: 'text', value: 'Inter Bold · 24/32' }, distance: 3, alternatives: 0 },
    message: { key: 'finding.typography/raw.none', params: { font: 'Inter Bold · 22/28' } },
  }),
  (i) => ({
    id: `origin/foreign-variable|node-${i}|fills:0::`, ruleId: 'origin/foreign-variable', category: 'origin', severity: 'error',
    node: node(i, 'Banner'), property: { field: 'fills', index: 0 }, current: { kind: 'variable', key: 'local-1', name: 'my-blue' },
    message: { key: 'finding.origin/foreign-variable.local', params: { name: 'my-blue' } },
  }),
  (i) => {
    const options = LOGO_VARIANTS.map(([key, style]) => ({ kind: 'component' as const, key, name: `Logo Demo · Estilo=${style}` }));
    const copy = i % 4 === 1;
    return {
      id: `brand/logo|node-${i}|logo:::`, ruleId: 'brand/logo', category: 'brand', severity: copy ? 'error' : 'warning',
      node: node(i, copy ? 'Group' : 'logo-demo.png', copy ? 'GROUP' : 'RECTANGLE'), property: { field: 'logo' },
      current: { kind: 'text', value: copy ? 'Group' : 'logo-demo.png' },
      suggestion: { match: copy ? 'exact' : 'nearest', target: options[0]!, options, value: { kind: 'component', key: options[0]!.key, name: options[0]!.name }, distance: 0, alternatives: 0 },
      message: copy ? { key: 'finding.brand/logo.copy', params: { name: options[0]!.name } } : { key: 'finding.brand/logo.named' },
    };
  },
  (i) => ({
    id: `component/detached|node-${i}|detachedInfo:::`, ruleId: 'component/detached', category: 'components', severity: 'error',
    node: node(i, 'Button copy'), property: { field: 'detachedInfo' }, current: { kind: 'component', key: 'cmp-button', name: 'Button · Type=Secondary' },
    message: { key: 'finding.component/detached.system', params: { name: 'Button · Type=Secondary' } },
  }),
];

/** Synthetic findings across rules, enough to exercise grouping and the virtualized list. */
export function demoFindings(count: number): Finding[] {
  return Array.from({ length: count }, (_, i) => (i % 2 === 0 ? colorFinding(i) : OTHERS[(i >> 1) % OTHERS.length]!(i)));
}
