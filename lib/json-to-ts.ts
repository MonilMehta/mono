function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

export function typeName(name: string): string {
  const words = name.match(/[a-zA-Z0-9]+/g);
  const value = words?.map(word => word[0].toUpperCase() + word.slice(1)).join('') || 'Root';
  return /^\d/.test(value) ? `Type${value}` : value;
}

interface TypeGenOptions {
  rootName?: string;
  useInterface?: boolean;
  optionalFields?: boolean;
  readonly?: boolean;
}

// Share the same object names and array member inference across TypeScript and Zod.
function generate(data: unknown, options: TypeGenOptions, zod: boolean): string {
  const { rootName = 'Root', useInterface = true, optionalFields = false, readonly = false } = options;
  const root = typeName(rootName);
  const names = new Set([root]);
  const shapes = new Map<string, string>();
  const defs: string[] = [];

  function infer(value: unknown, name: string, top = false): string {
    if (Array.isArray(value)) {
      const item = name.replace(/s$/, '') || 'Item';
      const itemName = item === name ? `${name}Item` : item;
      const types = [...new Set(value.map(v => infer(v, itemName)))];
      if (!types.length) return zod ? 'z.array(z.unknown())' : 'unknown[]';
      if (zod) return `z.array(${types.length === 1 ? types[0] : `z.union([${types.join(', ')}])`})`;
      return types.length === 1 ? `${types[0]}[]` : `(${types.join(' | ')})[]`;
    }
    if (!isPlainObject(value)) {
      const kind = value === null ? 'null' : typeof value;
      return zod ? `z.${kind}()` : kind;
    }

    // Infer children first so references in generated Zod constants are initialized.
    const fields = Object.entries(value).map(([key, v]) => {
      const safe = key === '__proto__' ? '["__proto__"]' : /^[a-zA-Z_$][\w$]*$/.test(key) ? key : JSON.stringify(key);
      const field = infer(v, typeName(key));
      if (zod) return `  ${safe}: ${field},`;
      return `  ${readonly ? 'readonly ' : ''}${safe}${optionalFields ? '?' : ''}: ${field};`;
    });
    let id = name;
    if (!top) {
      const shape = JSON.stringify([name, [...fields].sort()]);
      const known = shapes.get(shape);
      if (known) return known;
      let suffix = 2;
      while (names.has(id)) id = `${name}${suffix++}`;
      names.add(id);
      shapes.set(shape, id);
    }
    const body = `{\n${fields.join('\n')}\n}`;
    if (zod) {
      // A narrower union member must not swallow fields from a larger object.
      defs.push(`export const ${id}Schema = z.object(${body}).strict();`);
      return `${id}Schema`;
    }
    defs.push(useInterface ? `export interface ${id} ${body}` : `export type ${id} = ${body};`);
    return id;
  }

  const expression = infer(data, root, true);
  if (!isPlainObject(data)) {
    defs.push(zod ? `export const ${root}Schema = ${expression};` : `export type ${root} = ${expression};`);
  }
  return zod ? `import { z } from 'zod';\n\n${defs.join('\n\n')}` : defs.reverse().join('\n\n');
}

export function jsonToTypeScript(data: unknown, options: TypeGenOptions = {}): string {
  return generate(data, options, false);
}

export function jsonToZod(data: unknown, rootName = 'Root'): string {
  return generate(data, { rootName }, true);
}

export function sampleMock(data: unknown): unknown {
  if (Array.isArray(data)) {
    return data.length > 0 ? [sampleMock(data[0])] : [];
  }
  if (isPlainObject(data)) {
    return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, sampleMock(v)]));
  }
  if (typeof data === 'string') return 'string';
  if (typeof data === 'number') return 0;
  if (typeof data === 'boolean') return false;
  return null;
}

export function toFactory(data: unknown, rootName: string): string {
  const name = typeName(rootName);
  const mock = JSON.stringify(sampleMock(data), null, 2)
    .replace(/\n/g, '\n  ')
    .replace(/"__proto__":/g, '["__proto__"]:');
  if (!isPlainObject(data)) {
    return `export function create${name}(value: ${name} = ${mock}): ${name} {\n  return value;\n}`;
  }
  return `export function create${name}(overrides: Partial<${name}> = {}): ${name} {\n  return {\n    ...(${mock} as ${name}),\n    ...overrides,\n  };\n}`;
}
