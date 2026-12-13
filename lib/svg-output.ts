const svgNamespace = 'http://www.w3.org/2000/svg';

export function parseSvg(input: string): Element | null {
  if (typeof DOMParser === 'undefined' || !input.trim()) return null;
  const root = new DOMParser().parseFromString(input.trim(), 'image/svg+xml').documentElement;
  if (root.localName !== 'svg' || root.querySelector('parsererror')) return null;
  if (root.namespaceURI && root.namespaceURI !== svgNamespace) return null;
  if (!root.namespaceURI) root.removeAttribute('xmlns');

  // Removing whitespace inside text, styles or attribute values changes the artwork.
  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const node of Array.from(element.childNodes)) {
      if (node.nodeType === Node.COMMENT_NODE) node.remove();
      if (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim()
          && !element.closest('text, style, foreignObject, title, desc')
          && !element.hasAttribute('xml:space')) node.remove();
    }
  }
  return root;
}

export function standaloneSvg(root: Element, serialized = new XMLSerializer().serializeToString(root)) {
  return root.namespaceURI ? serialized : serialized.replace(/^<svg\b/, `<svg xmlns="${svgNamespace}"`);
}

function propName(name: string) {
  if (name === 'class') return 'className';
  if (name === 'tabindex') return 'tabIndex';
  if (/^(aria-|data-|--)/.test(name)) return name;
  return name.replace(/[-:]([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

function styleProp(value: string) {
  const style = document.createElement('span').style;
  style.cssText = value;
  return JSON.stringify(Object.fromEntries(Array.from(style, name => [propName(name), style.getPropertyValue(name)])));
}

const nativeElements = new Set([
  'svg', 'path', 'circle', 'rect', 'g', 'line', 'polygon', 'polyline', 'ellipse', 'defs',
  'linearGradient', 'radialGradient', 'stop', 'text', 'textPath', 'clipPath', 'image',
  'pattern', 'symbol', 'use', 'mask', 'marker', 'foreignObject',
]);

export function svgComponent(root: Element, native: boolean): string {
  const imports = new Set<string>();
  function render(element: Element): string {
    const name = element.localName;
    const tag = !native ? name : name === 'tspan' ? 'TSpan' : name[0].toUpperCase() + name.slice(1);
    if (native && tag !== 'Svg') imports.add(tag);
    const props: string[] = [];
    for (const { name, value } of Array.from(element.attributes)) {
      if (name.startsWith('xmlns') || /^on/i.test(name)) continue;
      if (native && name === 'xlink:href' && element.hasAttribute('href')) continue;
      const prop = native && name === 'xlink:href' ? 'href' : propName(name);
      if (prop === 'tabIndex') {
        if (/^[+-]?\d+$/.test(value.trim())) props.push(`tabIndex={${Number(value)}}`);
        continue;
      }
      const content = name === 'style' ? styleProp(value) : JSON.stringify(value);
      props.push(`${prop}={${content}}`);
    }
    if (element === root) props.push('{...props}');
    const start = [tag, ...props].join(' ');
    const children = Array.from(element.childNodes, child => {
      if (child.nodeType === 1) return render(child as Element);
      return child.textContent ? `{${JSON.stringify(child.textContent)}}` : '';
    }).join('');
    return children ? `<${start}>${children}</${tag}>` : `<${start} />`;
  }

  // Do not emit unimported native components for unsupported elements.
  if (native && Array.from(root.querySelectorAll('*')).some(el => !nativeElements.has(el.localName) && el.localName !== 'tspan')) {
    return `import { SvgXml, type SvgProps } from 'react-native-svg';\n\nfunction MyIcon(props: SvgProps) {\n  return <SvgXml xml={${JSON.stringify(standaloneSvg(root))}} {...props} />;\n}`;
  }
  const body = render(root);
  const header = native
    ? `import Svg, { ${['type SvgProps', ...imports].join(', ')} } from 'react-native-svg';`
    : "import type { SVGProps } from 'react';";
  const type = native ? 'SvgProps' : 'SVGProps<SVGSVGElement>';
  return `${header}\n\nfunction MyIcon(props: ${type}) {\n  return (\n    ${body}\n  );\n}`;
}
