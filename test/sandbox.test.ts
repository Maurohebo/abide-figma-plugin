import { beforeAll, describe, expect, it } from 'vitest';
import type { AuditSummary, Finding } from '../src/shared/findings';
import type { InventorySummary } from '../src/shared/inventory/schema';
import type { ActiveSystem, FixResult, RegistryScanResult } from '../src/shared/messages';
import { alias, createFakeFigma, node, solid, type FakeCollection, type FakeVariable } from './fake-figma';

// End-to-end run of the sandbox (src/sandbox/main.ts) against a fake Figma:
// register a design system file, then audit a consumer file with it.

const fake = createFakeFigma();

const prim: FakeCollection = {
  id: 'VariableCollectionId:1',
  key: 'col-prim',
  name: 'Primitives',
  modes: [{ modeId: '1:0', name: 'Value' }],
  defaultModeId: '1:0',
  hiddenFromPublishing: true,
};
const sem: FakeCollection = {
  id: 'VariableCollectionId:2',
  key: 'col-sem',
  name: 'Semantic',
  modes: [
    { modeId: '2:0', name: 'Light' },
    { modeId: '2:1', name: 'Dark' },
  ],
  defaultModeId: '2:0',
};
const color = (hex: string) => ({
  r: parseInt(hex.slice(1, 3), 16) / 255,
  g: parseInt(hex.slice(3, 5), 16) / 255,
  b: parseInt(hex.slice(5, 7), 16) / 255,
  a: 1,
});
const variables: FakeVariable[] = [
  { id: 'V:1', key: 'k-blue', name: 'blue/500', variableCollectionId: prim.id, resolvedType: 'COLOR', valuesByMode: { '1:0': color('#1A73E8') }, hiddenFromPublishing: false },
  { id: 'V:2', key: 'k-white', name: 'gray/0', variableCollectionId: prim.id, resolvedType: 'COLOR', valuesByMode: { '1:0': color('#FFFFFF') } },
  { id: 'V:3', key: 'k-bg-brand', name: 'bg/brand', variableCollectionId: sem.id, resolvedType: 'COLOR', scopes: ['FRAME_FILL', 'SHAPE_FILL'], valuesByMode: { '2:0': alias('V:1'), '2:1': alias('V:1') } },
  { id: 'V:4', key: 'k-text', name: 'text/primary', variableCollectionId: sem.id, resolvedType: 'COLOR', scopes: ['TEXT_FILL'], valuesByMode: { '2:0': color('#1A1A1A'), '2:1': alias('V:2') } },
  { id: 'V:5', key: 'k-bg-surface', name: 'bg/surface', variableCollectionId: sem.id, resolvedType: 'COLOR', scopes: ['FRAME_FILL'], valuesByMode: { '2:0': alias('V:2'), '2:1': color('#202124') } },
  { id: 'V:6', key: 'k-space', name: 'space/4', variableCollectionId: sem.id, resolvedType: 'FLOAT', scopes: ['GAP'], valuesByMode: { '2:0': 16, '2:1': 16 } },
  { id: 'V:7', key: 'k-bg-shape', name: 'bg/shape', variableCollectionId: sem.id, resolvedType: 'COLOR', scopes: ['SHAPE_FILL'], valuesByMode: { '2:0': alias('V:2'), '2:1': color('#202124') } },
  // Hidden from pickers (no scopes), used only through text styles.
  { id: 'V:8', key: 'k-type-size', name: 'type/size', variableCollectionId: sem.id, resolvedType: 'FLOAT', scopes: [], valuesByMode: { '2:0': 16, '2:1': 16 } },
];

const buttonSet = node('COMPONENT_SET', { name: 'Button', key: 'cs-button' }, [
  node('COMPONENT', { name: 'Type=Primary', key: 'c-primary', variantProperties: { Type: 'Primary' } }),
  node('COMPONENT', { name: 'Type=Ghost', key: 'c-ghost', variantProperties: { Type: 'Ghost' } }),
]);

// A logo family: the horizontal logo is symbol (shape A) + wordmark (shape B).
const wave = (seed: number) => (scale: number, dx: number, dy: number) => {
  const pts = Array.from({ length: 16 }, (_, i) => [i * 10 * scale + dx, (((i * seed) % 7) + (i % 3)) * scale + dy]);
  return `M ${pts[0]!.join(' ')} ` + pts.slice(1).map((p) => `L ${p.join(' ')}`).join(' ') + ' Z';
};
const shapeA = wave(3);
const shapeB = wave(5);
const vector = (name: string, data: string) => node('VECTOR', { name, vectorPaths: [{ windingRule: 'NONZERO', data }] });
const logoSet = node('COMPONENT_SET', { name: 'Logo Marca', key: 'cs-logo' }, [
  node('COMPONENT', { name: 'Estilo=Horizontal', key: 'c-logo-h', width: 120, height: 40, variantProperties: { Estilo: 'Horizontal' } }, [
    node('GROUP', { name: 'Símbolo' }, [vector('A', shapeA(1, 0, 0))]),
    vector('B', shapeB(1, 50, 0)),
  ]),
  node('COMPONENT', { name: 'Estilo=Isotipo', key: 'c-logo-iso', width: 40, height: 40, variantProperties: { Estilo: 'Isotipo' } }, [
    vector('A', shapeA(2, 0, 0)),
  ]),
]);

// Consumer file content
// Main component of the system button: radius 4 and the layers its instances show.
const systemButton = {
  key: 'c-primary',
  name: 'Type=Primary',
  type: 'COMPONENT',
  remote: true,
  parent: { type: 'COMPONENT_SET', key: 'cs-button', name: 'Button' },
  cornerRadius: 4,
  fills: [],
  children: [
    node('RECTANGLE', { name: 'From main', fills: [solid('#00FF00')] }),
    node('RECTANGLE', { name: 'Overridden', fills: [solid('#1A73E8')] }),
  ],
};
const localComponent = { key: 'local-cmp', name: 'My card', remote: false, parent: null };

const brandFrame = node('FRAME', { name: 'Hero', fills: [solid('#1A73E8')] });
const boundRect = node('RECTANGLE', { name: 'Bound', fills: [solid('#FFFFFF', { boundVariables: { color: alias('V:5') } })] });
const label = node('TEXT', { name: 'Label', fills: [solid('#1A1A1A')] });
const oddStroke = node('RECTANGLE', { name: 'Divider', strokes: [solid('#FF00AA')], strokeWeight: 1 });
const hidden = node('RECTANGLE', { name: 'Hidden', visible: false, fills: [solid('#123456')] });
const inherited = node('RECTANGLE', { name: 'From main', fills: [solid('#00FF00')] });
const overridden = node('RECTANGLE', { name: 'Overridden', fills: [solid('#1A74E9')] });
const instance = node('INSTANCE', { name: 'Card', main: systemButton }, [inherited, overridden]);
instance.overrides = [{ id: overridden.id, overriddenFields: ['fills'] }];
// The reported case: a system button whose corner radius was changed locally.
const pill = node('INSTANCE', { name: 'Pill', main: systemButton, cornerRadius: 12 });
pill.overrides = [{ id: pill.id, overriddenFields: ['cornerRadius'] }];
const stack = node('FRAME', {
  name: 'Stack',
  layoutMode: 'VERTICAL',
  primaryAxisAlignItems: 'MIN',
  layoutWrap: 'NO_WRAP',
  paddingTop: 16,
  paddingRight: 16,
  paddingBottom: 0,
  paddingLeft: 0,
  itemSpacing: 15,
  counterAxisSpacing: null,
});
const detached = node(
  'FRAME',
  { name: 'Copy', x: 10, y: 20, width: 120, height: 40, layoutSizingHorizontal: 'FIXED', layoutSizingVertical: 'HUG', detachedInfo: { type: 'library', componentKey: 'c-ghost' } },
  [node('TEXT', { name: 'Text', characters: 'Comprar' })],
);
const panel = node('FRAME', { name: 'Panel', cornerRadius: 8 });
// Importable library variant the detached layer came from.
const ghostComponent: Record<string, unknown> = {
  key: 'c-ghost',
  name: 'Type=Ghost',
  type: 'COMPONENT',
  remote: true,
  parent: { type: 'COMPONENT_SET', key: 'cs-button', name: 'Button' },
};
ghostComponent.createInstance = () =>
  node('INSTANCE', { name: 'Type=Ghost', main: ghostComponent, width: 96, height: 40 }, [node('TEXT', { name: 'Text', characters: 'Button' })]);
const localVar = node('RECTANGLE', { name: 'Local', fills: [solid('#000000', { boundVariables: { color: alias('L:1') } })] });
const primitive = node('RECTANGLE', { name: 'Prim', fills: [solid('#1A73E8', { boundVariables: { color: alias('V:1') } })] });
const foreign = node('INSTANCE', { name: 'Foreign', main: localComponent });
const shadow = node('RECTANGLE', { name: 'Shadow', effects: [{ type: 'DROP_SHADOW', visible: true }] });
// Variables owned by an applied style, or hidden from pickers, are not the layer's own decisions.
const styledText = node('TEXT', { name: 'StyledText', textStyleId: 'S:1', segmentBoundVariables: { fontSize: alias('V:8') } });
const styledPaint = node('RECTANGLE', { name: 'StyledPaint', fillStyleId: 'S:2', fills: [solid('#1A73E8', { boundVariables: { color: alias('V:1') } })] });
const hiddenVar = node('RECTANGLE', { name: 'HiddenVar', boundVariables: { opacity: alias('V:8') } });
const darkModes = { 'VariableCollectionId:2': '2:1' };
const darkLabel = node('TEXT', { name: 'DarkLabel', fills: [solid('#FFFFFF')], resolvedVariableModes: darkModes });
const dark = node('FRAME', { name: 'Dark', resolvedVariableModes: darkModes }, [darkLabel]);
// Logos: a library instance (fine, also inside a wrapper named "Logo"), a pasted
// copy renamed "Group 7", an image named like a logo, a local logo component, and
// an icon whose name only resembles the word.
const systemLogo = { key: 'c-logo-h', name: 'Estilo=Horizontal', type: 'COMPONENT', remote: true, parent: { type: 'COMPONENT_SET', key: 'cs-logo', name: 'Logo Marca' } };
const logoInstance = node('INSTANCE', { name: 'Logo Marca', main: systemLogo });
const logoWrapper = node('FRAME', { name: 'Logo' }, [logoInstance]);
const pastedLogo = node('GROUP', { name: 'Group 7', x: 100, y: 50, width: 60, height: 20 }, [
  vector('Vector', shapeA(0.5, 300, 10)),
  vector('Vector', shapeB(0.5, 325, 10)),
]);
const imageLogo = node('RECTANGLE', { name: 'logo-aliado.png', width: 80, height: 40, fills: [{ type: 'IMAGE', imageHash: 'img-1', visible: true, scaleMode: 'FIT' }] });
const oldLogo = node('INSTANCE', { name: 'Logo viejo', main: { key: 'local-logo', name: 'Logo viejo', remote: false, parent: null } });
const logoutIcon = vector('Icon/logout', 'M 0 0 L 10 0 L 10 10 Z');
// Importable library logo, to replace copies with.
const libraryLogo: Record<string, unknown> = { ...systemLogo };
libraryLogo.createInstance = () => node('INSTANCE', { name: 'Logo Marca', main: libraryLogo, width: 120, height: 40 });
const consumerPage = node('PAGE', { name: 'Checkout' }, [
  logoWrapper,
  pastedLogo,
  imageLogo,
  oldLogo,
  logoutIcon,
  brandFrame,
  boundRect,
  label,
  oddStroke,
  hidden,
  instance,
  pill,
  stack,
  detached,
  localVar,
  primitive,
  foreign,
  shadow,
  dark,
  styledText,
  styledPaint,
  hiddenVar,
  panel,
]);

const pluginData = (key: string) => (fake.api.root as unknown as { getPluginData(k: string): string }).getPluginData(key);

beforeAll(async () => {
  (globalThis as Record<string, unknown>).figma = fake.api;
  (globalThis as Record<string, unknown>).__html__ = '<html></html>';
  fake.load({
    name: 'DS Library',
    pages: [node('PAGE', { name: 'Components' }, [buttonSet, logoSet])],
    collections: [prim, sem],
    variables,
  });
  await import('../src/sandbox/main');
});

describe('sandbox', () => {
  let scan: RegistryScanResult;
  let saved: InventorySummary;

  it('registers the design system file', async () => {
    scan = (await fake.request('registry/scan')) as RegistryScanResult;
    const inv = scan.draft;
    expect(inv.variables.map((v) => v.name)).toEqual(['blue/500', 'gray/0', 'bg/brand', 'text/primary', 'bg/surface', 'space/4', 'bg/shape', 'type/size']);
    expect(inv.variables.find((v) => v.name === 'bg/brand')?.values['2:0']).toMatchObject({
      kind: 'alias',
      targetKey: 'k-blue',
      resolved: { kind: 'color' },
    });
    expect(inv.variables.find((v) => v.name === 'blue/500')).toMatchObject({ hidden: true, published: false });
    expect(Object.fromEntries(inv.collections.map((c) => [c.name, c.layer]))).toEqual({ Primitives: 'primitive', Semantic: 'semantic' });
    expect(inv.components.map((c) => [c.name, c.kind, c.setKey])).toEqual([
      ['Button', 'COMPONENT_SET', undefined],
      ['Type=Primary', 'COMPONENT', 'cs-button'],
      ['Type=Ghost', 'COMPONENT', 'cs-button'],
      ['Logo Marca', 'COMPONENT_SET', undefined],
      ['Estilo=Horizontal', 'COMPONENT', 'cs-logo'],
      ['Estilo=Isotipo', 'COMPONENT', 'cs-logo'],
    ]);
    expect(scan.stats.components).toMatchObject({ sets: 2, variants: 4, standalone: 0 });
    // Logos are detected by name and fingerprinted by artwork; the other components are not logos.
    expect(scan.stats.logos).toBe(2);
    const horizontal = inv.components.find((c) => c.key === 'c-logo-h')!.brand!;
    expect(horizontal.aspect).toBe(3);
    expect(horizontal.paths).toHaveLength(2);
    // The symbol is the same shape at another scale in both variants.
    expect(inv.components.find((c) => c.key === 'c-logo-iso')!.brand!.paths[0]).toBe(horizontal.paths[0]);
    expect(inv.components.find((c) => c.key === 'c-button-primary' || c.name === 'Type=Primary')!.brand).toBeUndefined();
    expect(inv.revision).toBe(1);
  });

  it('saves to the catalog and bumps the revision on re-registration', async () => {
    saved = (await fake.request('catalog/save', { inventory: scan.draft })) as InventorySummary;
    const again = (await fake.request('registry/scan')) as RegistryScanResult;
    expect(again.draft.id).toBe(saved.id);
    expect(again.draft.revision).toBe(2);
    expect(again.previousRevision).toBe(1);
  });

  it('activates the system in a consumer file and stores a copy there', async () => {
    fake.load({
      name: 'Checkout flow',
      pages: [consumerPage],
      collections: [{ id: 'VariableCollectionId:L', key: 'col-local', name: 'Local', modes: [{ modeId: 'L:0', name: 'Mode 1' }], defaultModeId: 'L:0' }],
      variables: [{ id: 'L:1', key: 'k-local', name: 'my-black', variableCollectionId: 'VariableCollectionId:L', resolvedType: 'COLOR', valuesByMode: { 'L:0': color('#000000') } }],
      remote: { variables, collections: [prim, sem] },
      libraries: [{ key: 'col-sem', name: 'Semantic', libraryName: 'DS Library' }],
      components: { 'c-ghost': ghostComponent, 'c-logo-h': libraryLogo },
    });
    const active = (await fake.request('system/set-active', { id: saved.id })) as ActiveSystem;
    expect(active).toMatchObject({ storedIn: 'document', libraryStatus: 'enabled' });
    expect(active.multiModeCollections.map((c) => c.name)).toEqual(['Semantic']);
    expect(pluginData('active:chunks')).toBe('1');
  });

  describe('audit', () => {
    let summary: AuditSummary;
    let findings: Finding[];
    const of = (rule: string) => findings.filter((f) => f.ruleId === rule);
    const names = (rule: string) => of(rule).map((f) => f.node.name).sort();

    beforeAll(async () => {
      const before = fake.events('audit/findings').length;
      summary = (await fake.request('audit/start', { scope: 'page' })) as AuditSummary;
      findings = fake.events('audit/findings').slice(before).flatMap((e) => e.findings as Finding[]);
    });

    it('reports raw colours, respecting instances, hidden nodes, scopes and modes', () => {
      expect(names('color/raw')).toEqual(['DarkLabel', 'Divider', 'Hero', 'Label', 'Overridden']);
      const byNode = Object.fromEntries(of('color/raw').map((f) => [f.node.name, f]));
      expect(byNode.Hero!.suggestion).toMatchObject({ match: 'exact', target: { name: 'bg/brand' }, alternatives: 0 });
      expect(byNode.Label!.suggestion).toMatchObject({ match: 'exact', target: { name: 'text/primary', modeName: 'Light' } });
      // In the dark frame, white text is text/primary (aliased to gray/0 in Dark).
      expect(byNode.DarkLabel!.suggestion).toMatchObject({ match: 'exact', target: { name: 'text/primary', modeName: 'Dark' } });
      expect(byNode.Overridden!.suggestion).toMatchObject({ match: 'nearest', target: { name: 'bg/brand' } });
      expect(byNode.Divider!.suggestion).toBeUndefined();
    });

    it('reports raw spacing with number suggestions and exempts 0', () => {
      const spacing = of('spacing/raw');
      expect(spacing.map((f) => f.property.field).sort()).toEqual(['itemSpacing', 'paddingRight', 'paddingTop']);
      expect(spacing.find((f) => f.property.field === 'paddingTop')!.suggestion).toMatchObject({ match: 'exact', target: { name: 'space/4' } });
      expect(spacing.find((f) => f.property.field === 'itemSpacing')!.suggestion).toMatchObject({ match: 'nearest', distance: 1 });
    });

    it('reports the modified button: raw radius and a local override of the system component', () => {
      expect(names('radius/raw')).toEqual(['Panel', 'Pill']);
      const overrides = of('component/override');
      expect(overrides.map((f) => [f.node.name, f.message.key])).toEqual(
        expect.arrayContaining([
          ['Pill', 'finding.component/override.root'],
          ['Overridden', 'finding.component/override.layer'],
        ]),
      );
      expect(overrides.find((f) => f.node.name === 'Pill')!.message.params).toMatchObject({
        component: 'Button · Type=Primary',
        groups: 't:group.radius',
      });
    });

    it('reports typography, strokes and effects', () => {
      expect(names('typography/raw')).toEqual(['DarkLabel', 'Label', 'Text']);
      expect(names('stroke/raw')).toEqual(['Divider']);
      expect(names('effects/raw')).toEqual(['Shadow']);
    });

    it('reports origin, components and token layers', () => {
      expect(of('origin/foreign-variable').map((f) => [f.node.name, f.message.key])).toEqual([['Local', 'finding.origin/foreign-variable.local']]);
      expect(of('component/foreign-instance').map((f) => [f.node.name, f.severity])).toEqual([['Foreign', 'error']]);
      expect(of('component/detached').map((f) => f.message.params)).toEqual([{ name: 'Button · Type=Ghost' }]);
      const primitiveUse = of('tokens/primitive-direct');
      expect(primitiveUse.map((f) => f.node.name)).toEqual(['Prim']);
      expect(primitiveUse[0]!.suggestion).toMatchObject({ target: { name: 'bg/brand' } });
      // bg/surface is scoped to frame fills only, but is bound to a rectangle: bg/shape has the same value for shapes.
      const mismatch = of('tokens/scope-mismatch');
      expect(mismatch.map((f) => f.node.name)).toEqual(['Bound']);
      // Style-owned and scope-less variables are not judged.
      const judged = findings.filter((f) => ['StyledText', 'StyledPaint', 'HiddenVar'].includes(f.node.name));
      expect(judged).toEqual([]);
      expect(mismatch[0]!.suggestion).toMatchObject({ match: 'exact', target: { name: 'bg/shape' } });
    });

    it('reports logo copies, look-alikes and logos from outside the system, but not library logos', () => {
      expect(of('brand/logo').map((f) => [f.node.name, f.severity, f.message.key])).toEqual([
        ['Group 7', 'error', 'finding.brand/logo.copy'],
        ['logo-aliado.png', 'warning', 'finding.brand/logo.named'],
        ['Logo viejo', 'error', 'finding.brand/logo.local'],
      ]);
      const copy = of('brand/logo')[0]!;
      // Identified by its artwork although renamed and scaled: the horizontal logo (symbol + wordmark).
      expect(copy.message.params).toEqual({ name: 'Logo Marca · Estilo=Horizontal' });
      expect(copy.suggestion).toMatchObject({ match: 'exact', target: { kind: 'component', key: 'c-logo-h' } });
      expect(copy.suggestion!.options!.map((o) => o.key)).toEqual(['c-logo-h', 'c-logo-iso']);
      // 80×40 image: the horizontal logo fits better than the square symbol.
      expect(of('brand/logo')[1]!.suggestion).toMatchObject({ match: 'nearest', target: { key: 'c-logo-h' } });
      // The local logo component is reported once, by the logo rule.
      expect(findings.filter((f) => f.node.name === 'Logo viejo').map((f) => f.ruleId)).toEqual(['brand/logo']);
      expect(summary.checkedByRule['brand/logo']).toBe(4);
    });

    it('summarises the run', () => {
      expect(summary.cancelled).toBe(false);
      expect(summary.errors + summary.warnings).toBe(findings.length);
      expect(summary.rulesRun).toContain('component/override');
      expect(summary.score).not.toBeNull();
    });
  });

  describe('apply suggestions', () => {
    let findings: Finding[];
    const find = (rule: string, name: string, field?: string) =>
      findings.find((f) => f.ruleId === rule && f.node.name === name && (!field || f.property.field === field))!;
    const fixOf = (f: Finding) => ({ findingId: f.id, nodeId: f.node.id, property: f.property, target: f.suggestion!.target });

    beforeAll(async () => {
      const before = fake.events('audit/findings').length;
      await fake.request('audit/start', { scope: 'page' });
      findings = fake.events('audit/findings').slice(before).flatMap((e) => e.findings as Finding[]);
    });

    it('binds the suggested variable to the exact paint and field, as one undo step', async () => {
      const undoBefore = fake.api.undoSteps;
      const items = [fixOf(find('color/raw', 'Hero')), fixOf(find('spacing/raw', 'Stack', 'paddingTop'))];
      const result = (await fake.request('fix/apply', { items })) as FixResult;
      expect(result).toEqual({ applied: items.map((i) => i.findingId), failed: [] });
      expect((brandFrame.fills as { boundVariables?: { color: { id: string } } }[])[0]!.boundVariables?.color.id).toBe('V:3');
      expect((stack.boundVariables as Record<string, { id: string }>).paddingTop!.id).toBe('V:6');
      expect(fake.api.undoSteps).toBe(undoBefore + 1);
    });

    it('rebinds a variable used outside its scopes', async () => {
      const result = (await fake.request('fix/apply', { items: [fixOf(find('tokens/scope-mismatch', 'Bound'))] })) as FixResult;
      expect(result.failed).toEqual([]);
      expect((boundRect.fills as { boundVariables?: { color: { id: string } } }[])[0]!.boundVariables?.color.id).toBe('V:7');
    });

    it('no longer reports fixed properties', async () => {
      const before = fake.events('audit/findings').length;
      await fake.request('audit/start', { scope: 'page' });
      const after = fake.events('audit/findings').slice(before).flatMap((e) => e.findings as Finding[]);
      expect(after.some((f) => f.ruleId === 'color/raw' && f.node.name === 'Hero')).toBe(false);
      expect(after.some((f) => f.node.name === 'Stack' && f.property.field === 'paddingTop')).toBe(false);
      expect(after.some((f) => f.node.name === 'Stack' && f.property.field === 'itemSpacing')).toBe(true);
    });

    it('reports layers that no longer exist', async () => {
      const item = { ...fixOf(find('color/raw', 'Label')), nodeId: 'gone:1' };
      const result = (await fake.request('fix/apply', { items: [item] })) as FixResult;
      expect(result.failed).toEqual([{ findingId: item.findingId, code: 'fix/node-missing' }]);
    });

    it('refuses to edit in Dev Mode', async () => {
      fake.api.editorType = 'dev';
      try {
        await expect(fake.request('fix/apply', { items: [fixOf(find('color/raw', 'Label'))] })).rejects.toThrow(/fix\/read-only/);
      } finally {
        fake.api.editorType = 'figma';
      }
    });
  });

  describe('ignore warnings', () => {
    const audit = async () => {
      const before = fake.events('audit/findings').length;
      const summary = (await fake.request('audit/start', { scope: 'page' })) as AuditSummary;
      return { summary, findings: fake.events('audit/findings').slice(before).flatMap((e) => e.findings as Finding[]) };
    };
    const pillOverride = (findings: Finding[]) => findings.find((f) => f.ruleId === 'component/override' && f.node.name === 'Pill')!;

    it('hides an ignored warning from the counts, keeps it in the file and lists it as ignored', async () => {
      const first = await audit();
      await fake.request('ignore/set', { items: [{ nodeId: pill.id, ruleId: 'component/override' }], ignored: true });
      expect(pluginData('ignore:v1')).toContain('component/override');

      const second = await audit();
      expect(pillOverride(second.findings).ignored).toBe(true);
      expect(second.summary.ignored).toBe(1);
      expect(second.summary.warnings).toBe(first.summary.warnings - 1);
    });

    it('never ignores errors, even if stored', async () => {
      await fake.request('ignore/set', { items: [{ nodeId: pill.id, ruleId: 'radius/raw' }], ignored: true });
      const { findings } = await audit();
      const radius = findings.find((f) => f.ruleId === 'radius/raw' && f.node.name === 'Pill')!;
      expect(radius.severity).toBe('error');
      expect(radius.ignored).toBeUndefined();
    });

    it('restores ignored warnings', async () => {
      await fake.request('ignore/set', {
        items: [
          { nodeId: pill.id, ruleId: 'component/override' },
          { nodeId: pill.id, ruleId: 'radius/raw' },
        ],
        ignored: false,
      });
      expect(pluginData('ignore:v1')).toBe('');
      const { findings, summary } = await audit();
      expect(pillOverride(findings).ignored).toBeUndefined();
      expect(summary.ignored).toBe(0);
    });
  });

  describe('detached instances', () => {
    const detachedFindings = async () => {
      const before = fake.events('audit/findings').length;
      await fake.request('audit/start', { scope: 'page' });
      return fake.events('audit/findings').slice(before).flatMap((e) => (e.findings as Finding[]).filter((f) => f.ruleId === 'component/detached'));
    };

    it('records a request: the layer becomes a tracked warning with a visible annotation', async () => {
      const result = (await fake.request('detached/request', {
        nodeId: detached.id,
        note: 'Falta la variante Ghost con ícono',
        annotation: '**Instancia solicitada**',
      })) as { annotated: boolean; findings: Finding[] };
      expect(result.annotated).toBe(true);
      expect(result.findings).toMatchObject([
        { severity: 'warning', request: { note: 'Falta la variante Ghost con ícono' }, message: { key: 'finding.component/detached.requested' } },
      ]);
      expect(detached.annotations).toEqual([{ labelMarkdown: '**Instancia solicitada**', categoryId: 'cat-1' }]);
      expect((await detachedFindings())[0]).toMatchObject({ severity: 'warning', request: { note: 'Falta la variante Ghost con ícono' } });
    });

    it('removes the request and its annotation', async () => {
      const result = (await fake.request('detached/cancel-request', { nodeId: detached.id })) as { findings: Finding[] };
      expect(result.findings).toMatchObject([{ severity: 'error', message: { key: 'finding.component/detached.system' } }]);
      expect(detached.annotations).toEqual([]);
    });

    it('can be ignored although it is an error: a detachment is sometimes needed', async () => {
      await fake.request('ignore/set', { items: [{ nodeId: detached.id, ruleId: 'component/detached' }], ignored: true });
      expect((await detachedFindings())[0]).toMatchObject({ severity: 'error', ignored: true });
      await fake.request('ignore/set', { items: [{ nodeId: detached.id, ruleId: 'component/detached' }], ignored: false });
      expect((await detachedFindings())[0]!.ignored).toBeUndefined();
    });

    it('replaces the layer with the variant it came from, keeping place, size and texts', async () => {
      const index = consumerPage.children!.indexOf(detached);
      const undoBefore = fake.api.undoSteps;
      const result = (await fake.request('detached/replace', { nodeId: detached.id })) as { instanceId: string; texts: number };
      const instance = consumerPage.children![index]!;
      expect(consumerPage.children).not.toContain(detached);
      expect(instance).toMatchObject({ id: result.instanceId, type: 'INSTANCE', name: 'Copy', x: 10, y: 20, width: 120 });
      expect(instance.children![0]!.characters).toBe('Comprar');
      expect(result.texts).toBe(1);
      expect(fake.api.undoSteps).toBe(undoBefore + 1);
      expect(await detachedFindings()).toEqual([]);
    });
  });

  describe('reset overrides', () => {
    const reset = async (target: { id: string }, groups: string[]) =>
      (await fake.request('override/reset', { nodeId: target.id, groups })) as { findings: Finding[] };

    it('restores the radius of the modified button to the component value', async () => {
      const { findings } = await reset(pill, ['radius']);
      expect(pill.cornerRadius).toBe(4);
      // Figma may keep "cornerRadius" in the override list; equal values are no longer reported.
      expect(pill.overrides).toEqual([{ id: pill.id, overriddenFields: ['cornerRadius'] }]);
      expect(findings.filter((f) => f.ruleId === 'component/override' || f.ruleId === 'radius/raw')).toEqual([]);
    });

    it('restores a modified fill inside an instance from the matching component layer', async () => {
      const { findings } = await reset(overridden, ['fill']);
      expect((overridden.fills as { color: unknown }[])[0]!.color).toEqual((systemButton.children[1]!.fills as { color: unknown }[])[0]!.color);
      expect(findings).toEqual([]);
    });

    it('is not available in Dev Mode', async () => {
      fake.api.editorType = 'dev';
      try {
        await expect(reset(pill, ['radius'])).rejects.toThrow(/fix\/read-only/);
      } finally {
        fake.api.editorType = 'figma';
      }
    });
  });

  describe('profiles', () => {
    const audit = async () => {
      const before = fake.events('audit/findings').length;
      const summary = (await fake.request('audit/start', { scope: 'page' })) as AuditSummary;
      return { summary, findings: fake.events('audit/findings').slice(before).flatMap((e) => e.findings as Finding[]) };
    };

    it('turns rules off and changes their severity for this file', async () => {
      const state = await fake.request('profile/set', {
        profile: { rules: { 'color/raw': { enabled: false }, 'component/override': { severity: 'error' }, 'radius/raw': { severity: 'warning' } } },
      });
      expect(state).toEqual({
        system: null,
        document: { rules: { 'color/raw': { enabled: false }, 'component/override': { severity: 'error' }, 'radius/raw': { severity: 'warning' } } },
      });
      const { summary, findings } = await audit();
      expect(summary.rulesDisabled).toEqual(['color/raw']);
      expect(summary.rulesRun).not.toContain('color/raw');
      expect(findings.some((f) => f.ruleId === 'color/raw')).toBe(false);
      expect(findings.filter((f) => f.ruleId === 'component/override').every((f) => f.severity === 'error')).toBe(true);
      expect(findings.filter((f) => f.ruleId === 'radius/raw').map((f) => f.severity)).toEqual(['warning']);
    });

    it('goes back to the defaults when cleared', async () => {
      expect(await fake.request('profile/set', { profile: null })).toEqual({ system: null, document: null });
      expect(pluginData('config:profile:v1')).toBe('');
      const { summary, findings } = await audit();
      expect(summary.rulesDisabled).toEqual([]);
      expect(findings.some((f) => f.ruleId === 'color/raw')).toBe(true);
    });

    it('cannot be changed in Dev Mode', async () => {
      fake.api.editorType = 'dev';
      try {
        await expect(fake.request('profile/set', { profile: null })).rejects.toThrow(/profile\/read-only/);
      } finally {
        fake.api.editorType = 'figma';
      }
    });
  });

  describe('logos', () => {
    it('replaces a copy with the library logo, fitted and centred in the same box, as one undo step', async () => {
      const index = consumerPage.children!.indexOf(pastedLogo);
      const undoBefore = fake.api.undoSteps;
      const result = (await fake.request('brand/replace', { nodeId: pastedLogo.id, componentKey: 'c-logo-h' })) as { instanceId: string };
      const logo = consumerPage.children![index]!;
      expect(consumerPage.children).not.toContain(pastedLogo);
      expect(logo).toMatchObject({ id: result.instanceId, type: 'INSTANCE', x: 100, y: 50, width: 60, height: 20 });
      expect(fake.api.undoSteps).toBe(undoBefore + 1);

      const before = fake.events('audit/findings').length;
      await fake.request('audit/start', { scope: 'page' });
      const after = fake.events('audit/findings').slice(before).flatMap((e) => e.findings as Finding[]);
      expect(after.filter((f) => f.ruleId === 'brand/logo').map((f) => f.node.name)).toEqual(['logo-aliado.png', 'Logo viejo']);
    });

    it('is not available in Dev Mode', async () => {
      fake.api.editorType = 'dev';
      try {
        await expect(fake.request('brand/replace', { nodeId: imageLogo.id, componentKey: 'c-logo-h' })).rejects.toThrow(/fix\/read-only/);
      } finally {
        fake.api.editorType = 'figma';
      }
    });
  });

  it('reports a basic audit without inventory', async () => {
    await fake.request('system/set-active', { id: null });
    const before = fake.events('audit/notices').length;
    await fake.request('audit/start', { scope: 'page' });
    const notices = fake.events('audit/notices').slice(before).flatMap((e) => e.notices as { code: string }[]);
    expect(notices.map((n) => n.code)).toContain('no-inventory');
  });

  it('builds a variables-only inventory from an enabled library', async () => {
    const libraries = (await fake.request('library/list')) as { libraryName: string; collections: { key: string }[] }[];
    expect(libraries).toEqual([{ libraryName: 'DS Library', collections: [{ key: 'col-sem', name: 'Semantic' }] }]);
    const inv = (await fake.request('library/import', { libraryName: 'DS Library', collectionKeys: ['col-sem'] })) as {
      origin: string;
      coverage: Record<string, boolean>;
      variables: { name: string; values: Record<string, { kind: string; resolved?: unknown }> }[];
    };
    expect(inv.origin).toBe('library-import');
    expect(inv.coverage).toEqual({ variables: true, styles: false, components: false });
    expect(inv.variables.map((v) => v.name)).toEqual(['bg/brand', 'text/primary', 'bg/surface', 'space/4', 'bg/shape', 'type/size']);
    expect(inv.variables[0]!.values['2:0']).toMatchObject({ kind: 'alias', resolved: { kind: 'color' } });
  });

  it('stays read-only in Dev Mode', async () => {
    fake.api.editorType = 'dev';
    try {
      await expect(fake.request('library/import', { libraryName: 'DS Library', collectionKeys: ['col-sem'] })).rejects.toThrow(
        /library\/read-only/,
      );
      const before = pluginData('active:chunks');
      const active = (await fake.request('system/set-active', { id: saved.id })) as ActiveSystem;
      expect(active.storedIn).toBe('session');
      expect(pluginData('active:chunks')).toBe(before);
    } finally {
      fake.api.editorType = 'figma';
    }
  });

  it('focuses a node', async () => {
    expect(await fake.request('node/focus', { nodeId: label.id })).toEqual({ found: true });
    expect(await fake.request('node/focus', { nodeId: 'missing' })).toEqual({ found: false });
  });
});
