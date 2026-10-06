// Minimal in-memory stand-in for the Figma Plugin API, covering only what the
// sandbox uses. Lets integration tests drive src/sandbox through its message
// protocol without Figma.

type Json = Record<string, unknown>;

export interface FakeNode extends Json {
  id: string;
  name: string;
  type: string;
  visible: boolean;
  parent?: FakeNode | null;
  children?: FakeNode[];
}

const rgb = (hex: string) => {
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
  return { r: n(1), g: n(3), b: n(5) };
};

export const solid = (hex: string, extra: Json = {}) => ({ type: 'SOLID', color: rgb(hex), opacity: 1, visible: true, ...extra });
export const alias = (id: string) => ({ type: 'VARIABLE_ALIAS', id });

let ids = 0;
export function node(type: string, props: Json = {}, children?: FakeNode[]): FakeNode {
  const n: FakeNode = {
    id: `${++ids}:1`,
    name: `${type.toLowerCase()} ${ids}`,
    type,
    visible: true,
    fills: [],
    strokes: [],
    effects: [],
    fillStyleId: '',
    strokeStyleId: '',
    effectStyleId: '',
    resolvedVariableModes: {},
    ...(type === 'TEXT'
      ? {
          characters: 'Text',
          textStyleId: '',
          fontName: { family: 'Inter', style: 'Regular' },
          fontSize: 16,
          lineHeight: { unit: 'AUTO' },
          letterSpacing: { unit: 'PERCENT', value: 0 },
        }
      : {}),
    ...props,
  };
  if (type === 'TEXT') {
    n.getStyledTextSegments = () => [
      {
        start: 0,
        end: String(n.characters).length,
        characters: n.characters,
        fills: n.fills,
        fillStyleId: n.fillStyleId,
        textStyleId: n.textStyleId,
        fontName: n.fontName,
        fontSize: n.fontSize,
        lineHeight: n.lineHeight,
        letterSpacing: n.letterSpacing,
        boundVariables: n.segmentBoundVariables ?? {},
      },
    ];
  }
  const data = new Map<string, string>();
  n.getPluginData = (k: string) => data.get(k) ?? '';
  n.setPluginData = (k: string, v: string) => (v === '' ? data.delete(k) : data.set(k, v));
  n.annotations ??= [];
  n.findAll = (predicate: (x: FakeNode) => boolean) => {
    const out: FakeNode[] = [];
    const walk = (x: FakeNode) => (x.children ?? []).forEach((c) => (predicate(c) && out.push(c), walk(c)));
    walk(n);
    return out;
  };
  n.remove = () => {
    const siblings = n.parent?.children;
    if (siblings) siblings.splice(siblings.indexOf(n), 1);
    n.parent = null;
  };
  n.insertChild = (index: number, child: FakeNode) => {
    n.children ??= [];
    n.children.splice(index, 0, child);
    child.parent = n;
  };
  n.resize = (w: number, h: number) => {
    n.width = w;
    n.height = h;
  };
  n.rescale = (scale: number) => {
    n.width = Number(n.width ?? 0) * scale;
    n.height = Number(n.height ?? 0) * scale;
  };
  n.setBoundVariable = (field: string, variable: { id: string } | null) => {
    const bound = { ...((n.boundVariables as Json | undefined) ?? {}) };
    if (variable) bound[field] = alias(variable.id);
    else delete bound[field];
    n.boundVariables = bound;
  };
  if (type === 'TEXT') {
    n.getRangeAllFontNames = () => [n.fontName];
    n.setTextStyleIdAsync = async (id: string) => {
      n.textStyleId = id;
    };
  }
  if (type === 'INSTANCE') {
    n.overrides ??= [];
    n.getMainComponentAsync = async () => n.main ?? null;
  }
  if (children) {
    n.children = children;
    for (const c of children) c.parent = n;
  }
  return n;
}

function pluginDataStore() {
  const data = new Map<string, string>();
  return {
    getPluginData: (k: string) => data.get(k) ?? '',
    setPluginData: (k: string, v: string) => (v === '' ? data.delete(k) : data.set(k, v)),
    data,
  };
}

export interface FakeVariable extends Json {
  id: string;
  key: string;
  name: string;
  variableCollectionId: string;
  resolvedType: string;
  valuesByMode: Record<string, unknown>;
}

export interface FakeCollection extends Json {
  id: string;
  key: string;
  name: string;
  modes: { modeId: string; name: string }[];
  defaultModeId: string;
}

export interface FakeFile {
  name: string;
  pages: FakeNode[];
  collections: FakeCollection[];
  variables: FakeVariable[];
  /** Variables reachable by id but not local (remote, from a library). */
  remote?: { variables: FakeVariable[]; collections: FakeCollection[] };
  libraries?: { key: string; name: string; libraryName: string }[];
  styles?: (Json & { id: string; key: string; name: string; remote: boolean })[];
  /** Library components importable by key. */
  components?: Record<string, Json>;
}

export function createFakeFigma() {
  const messages: unknown[] = [];
  const storage = new Map<string, unknown>();
  let onmessage: ((msg: unknown) => void) | undefined;
  let file: FakeFile;
  let root: Json & { children: FakeNode[] };

  const publishable = <T extends Json>(o: T, extra: Json = {}) => ({
    remote: false,
    hiddenFromPublishing: false,
    scopes: ['ALL_SCOPES'],
    getPublishStatusAsync: async () => 'CURRENT',
    ...o,
    ...extra,
  });
  const styles = () => file.styles ?? [];

  const allVariables = () => [
    ...file.variables.map((v) => publishable(v)),
    ...(file.remote?.variables ?? []).map((v) => publishable(v, { remote: true })),
  ];
  const allCollections = () => [
    ...file.collections.map((c) => publishable(c)),
    ...(file.remote?.collections ?? []).map((c) => publishable(c, { remote: true })),
  ];

  const findAll = (n: FakeNode, types: string[], out: FakeNode[] = []) => {
    for (const c of n.children ?? []) {
      if (types.includes(c.type)) out.push(c);
      findAll(c, types, out);
    }
    return out;
  };

  let undoSteps = 0;
  const categories: { id: string; label: string; color: string }[] = [];
  const api = {
    annotations: {
      getAnnotationCategoriesAsync: async () => [...categories],
      addAnnotationCategoryAsync: async ({ label, color }: { label: string; color: string }) => {
        const category = { id: `cat-${categories.length + 1}`, label, color };
        categories.push(category);
        return category;
      },
    },
    importComponentByKeyAsync: async (key: string) => {
      const component = file.components?.[key];
      if (!component) throw new Error(`no component ${key}`);
      return component;
    },
    mixed: Symbol('mixed'),
    commitUndo: () => {
      undoSteps += 1;
    },
    get undoSteps() {
      return undoSteps;
    },
    loadFontAsync: async () => {},
    importStyleByKeyAsync: async (key: string) => {
      const style = styles().find((st) => st.key === key);
      if (!style) throw new Error(`no style ${key}`);
      return style;
    },
    editorType: 'figma',
    mode: 'default',
    skipInvisibleInstanceChildren: false,
    get root() {
      return root;
    },
    currentPage: undefined as unknown as FakeNode,
    showUI: () => {},
    on: () => {},
    ui: {
      postMessage: (msg: unknown) => messages.push(msg),
      set onmessage(fn: (msg: unknown) => void) {
        onmessage = fn;
      },
    },
    clientStorage: {
      getAsync: async (k: string) => storage.get(k),
      setAsync: async (k: string, v: unknown) => void storage.set(k, structuredClone(v)),
      deleteAsync: async (k: string) => void storage.delete(k),
    },
    base64Encode: (bytes: Uint8Array) => Buffer.from(bytes).toString('base64'),
    base64Decode: (s: string) => new Uint8Array(Buffer.from(s, 'base64')),
    getLocalPaintStylesAsync: async () => [],
    getLocalTextStylesAsync: async () => [],
    getLocalEffectStylesAsync: async () => [],
    getLocalGridStylesAsync: async () => [],
    getStyleByIdAsync: async (id: string) => styles().find((st) => st.id === id) ?? null,
    getNodeByIdAsync: async (id: string) => {
      const walk = (n: FakeNode): FakeNode | null =>
        n.id === id ? n : ((n.children ?? []).map(walk).find(Boolean) ?? null);
      for (const p of file.pages) {
        const hit = walk(p);
        if (hit) return hit;
      }
      return null;
    },
    setCurrentPageAsync: async (page: FakeNode) => {
      api.currentPage = page;
    },
    viewport: { scrollAndZoomIntoView: () => {} },
    variables: {
      getLocalVariableCollectionsAsync: async () => file.collections.map((c) => publishable(c)),
      getLocalVariablesAsync: async () => file.variables.map((v) => publishable(v)),
      getVariableByIdAsync: async (id: string) => allVariables().find((v) => v.id === id) ?? null,
      getVariableCollectionByIdAsync: async (id: string) => allCollections().find((c) => c.id === id) ?? null,
      setBoundVariableForPaint: (paint: Json, _field: string, variable: { id: string }) => ({
        ...paint,
        boundVariables: { color: alias(variable.id) },
      }),
      createVariableAlias: (variable: { id: string }) => alias(variable.id),
      importVariableByKeyAsync: async (key: string) => {
        const v = allVariables().find((x) => x.key === key);
        if (!v) throw new Error(`no variable ${key}`);
        return { ...v, remote: true };
      },
    },
    teamLibrary: {
      getAvailableLibraryVariableCollectionsAsync: async () => file.libraries ?? [],
      getVariablesInLibraryCollectionAsync: async (collectionKey: string) => {
        const c = allCollections().find((x) => x.key === collectionKey);
        return allVariables()
          .filter((v) => v.variableCollectionId === c?.id)
          .map((v) => ({ key: v.key, name: v.name, resolvedType: v.resolvedType }));
      },
    },
  };

  function load(next: FakeFile) {
    file = next;
    for (const page of next.pages) {
      Object.assign(page, {
        selection: [],
        loadAsync: async () => {},
        findAllWithCriteria: ({ types }: { types: string[] }) => findAll(page, types),
      });
      for (const c of page.children ?? []) c.parent = page;
    }
    root = { name: next.name, type: 'DOCUMENT', children: next.pages, ...pluginDataStore() };
    for (const p of next.pages) p.parent = root as unknown as FakeNode;
    api.currentPage = next.pages[0]!;
  }

  let nextId = 1;
  /** Sends a request through the plugin protocol and resolves with its response. */
  async function request(type: string, payload?: unknown): Promise<unknown> {
    const id = nextId++;
    onmessage?.({ kind: 'request', id, type, payload });
    for (let i = 0; i < 2000; i++) {
      const res = messages.find((m) => (m as Json).kind === 'response' && (m as Json).id === id) as Json | undefined;
      if (res) {
        if (!res.ok) throw new Error(`${type}: ${JSON.stringify(res.error)}`);
        return res.result;
      }
      await new Promise((r) => setTimeout(r, 1));
    }
    throw new Error(`${type}: no response`);
  }

  const events = (type: string) => messages.filter((m) => (m as Json).kind === 'event' && (m as Json).type === type) as Json[];

  return { api, load, request, events, messages, storage };
}
